import { Injectable, computed, signal } from '@angular/core';
import {
  GEMINI_FREE_PRESET_MODELS,
  GeminiAdapterError,
  GeminiModelAdapter,
  listGeminiModels,
  type GeminiModelInfo,
} from '@erp-intent/adapter-gemini';
import { MockModelAdapter } from '@erp-intent/adapter-mock';
import {
  OpenAICompatibleAdapterError,
  OpenAICompatibleModelAdapter,
  type OpenAIResponseFormatMode,
} from '@erp-intent/adapter-openai-compatible';
import {
  AssistantEngine,
  ForbiddenError,
  ModelOutputError,
  PERMISSIONS,
  UsageMeter,
  buildDraftView,
  checkAssistantAccess,
  createEmptySession,
  evaluateQuota,
  formatDraftFieldValue,
  type AssistantTurn,
  type Assumption,
  type DateRange,
  type DraftView,
  type EngineContext,
  type ExtractionRequest,
  type ExtractionResponse,
  type ModelAdapter,
  type ModuleId,
  type Permission,
  type QuickOption,
  type QuickValue,
  type QuotaStatus,
  type SessionState,
  type TenantContext,
  type TenantPlan,
  type UsageRecord,
  type UsageSummary,
  type UserContext,
} from '@erp-intent/core';
import {
  createDemoErp,
  type DemoProduct,
  type DemoPurchaseOrder,
  type DemoSalesOrder,
  type DemoSupplier,
  type DemoUser,
  type TabularReport,
} from '@erp-intent/demo-erp';
import type { ReportExportFormat } from '@erp-intent/report-export';

export type UserPresetId = 'admin' | 'cashier' | 'guest';
export type AdapterKind = 'mock' | 'gemini' | 'openai-compatible';
export type ModelTestStatus = 'idle' | 'testing' | 'ok' | 'error';
export type LabPlanPreset = 'FREE_TIER' | 'PAY_AS_YOU_GO' | 'LOCKED';
export type SidebarViewId = ModuleId | 'monitoring';

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly markdown: string;
  readonly kind:
    | 'text'
    | 'choice'
    | 'ambiguous'
    | 'missing'
    | 'ready'
    | 'query_result'
    | 'executed'
    | 'error'
    | 'discarded';
  readonly options?: readonly QuickOption[];
  readonly suggestions?: readonly QuickOption[];
  readonly report?: TabularReport;
  readonly assumptions?: readonly Assumption[];
  readonly periodRange?: DateRange;
}

const PRESET_PERMISSIONS: Readonly<Record<UserPresetId, readonly Permission[]>> = {
  admin: [...PERMISSIONS],
  cashier: ['assistant.access', 'sales.create', 'reports.view'],
  guest: ['reports.view'],
};

const PRESET_USER_IDS: Readonly<Record<UserPresetId, string>> = {
  admin: 'ana-admin',
  cashier: 'carlos-caja',
  guest: 'invitado',
};

function isTabularReport(value: unknown): value is TabularReport {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'columns' in value &&
    'rows' in value &&
    'summary' in value
  );
}

function formatDraftBullets(draft: DraftView): string {
  const filled: string[] = [];
  for (const section of draft.sections) {
    for (const field of section.fields) {
      if (field.value !== undefined && field.value !== null && field.value !== '') {
        filled.push(`- **${field.label}:** ${formatDraftFieldValue(field)}`);
      }
    }
  }
  return filled.length > 0 ? `\n${filled.join('\n')}` : '';
}

function formatModelError(error: unknown): string {
  if (error instanceof GeminiAdapterError || error instanceof OpenAICompatibleAdapterError) {
    const status = error.statusCode;
    if (status === 401 || status === 403) {
      return `Credenciales inválidas o sin permisos para el modelo (HTTP ${status}). Verifica tu API key en la barra superior.`;
    }
    if (status === 404) {
      return 'Modelo o endpoint no encontrado (HTTP 404). Revisa el nombre del modelo y la URL configurada.';
    }
    if (status === 429) {
      return 'Límite de cuota o solicitudes alcanzado (HTTP 429). Espera unos segundos o revisa los límites de tu cuenta.';
    }
    if (status === 400) {
      return 'El proveedor rechazó la solicitud (HTTP 400). Verifica el nombre del modelo y el formato de salida configurado.';
    }
    if (status !== undefined) {
      return `El modelo respondió con un error HTTP ${status}. Verifica la configuración e intenta de nuevo.`;
    }
    return 'Ocurrió un error al consultar el modelo. Verifica la configuración e intenta de nuevo.';
  }
  if (error instanceof ModelOutputError) {
    return 'El modelo devolvió una respuesta fuera del formato esperado. Intenta reformular la solicitud o cambiar de modelo.';
  }
  return 'No se pudo conectar con el modelo (error de red o CORS). Verifica tu conexión, la URL y que el servicio permita peticiones desde el navegador.';
}

@Injectable({ providedIn: 'root' })
export class AssistantSessionStore {
  private readonly erp = createDemoErp();
  readonly usageRecords = signal<readonly UsageRecord[]>([]);
  private readonly meter = new UsageMeter({
    onRecord: (record) => {
      this.usageRecords.update((current) => [record, ...current]);
    },
  });
  private messageSeq = 0;

  // Access Lab state (100% volatile in-memory)
  readonly labPlanPreset = signal<LabPlanPreset>('FREE_TIER');
  readonly tenantPlan = computed<TenantPlan>(() =>
    this.labPlanPreset() === 'LOCKED' ? 'LOCKED' : 'PROMO_INCLUDED',
  );
  readonly selectedUserPreset = signal<UserPresetId>('admin');
  readonly customPermissions = signal<readonly Permission[]>([...PERMISSIONS]);
  readonly lastDirectTestResult = signal<string | null>(null);

  readonly tenant = computed<TenantContext>(() => {
    const preset = this.labPlanPreset();
    if (preset === 'LOCKED') {
      return { tenantId: 'nueva-empresa', plan: 'LOCKED' };
    }
    if (preset === 'PAY_AS_YOU_GO') {
      return {
        tenantId: 'demo-sa',
        plan: 'PROMO_INCLUDED',
        quota: { billingMode: 'PAY_AS_YOU_GO', includedCredits: 5, overageRateUsd: 0.01 },
      };
    }
    return {
      tenantId: 'demo-sa',
      plan: 'PROMO_INCLUDED',
      quota: { billingMode: 'FREE_TIER', includedCredits: 5 },
    };
  });

  readonly user = computed<UserContext>(() => ({
    userId: PRESET_USER_IDS[this.selectedUserPreset()],
    permissions: this.customPermissions(),
  }));

  readonly assistantDecision = computed(() =>
    checkAssistantAccess(this.tenant(), this.user()),
  );
  readonly canUseAssistant = computed(() => this.assistantDecision().allowed);
  readonly accessDeniedMessage = computed<string | null>(() => {
    const decision = this.assistantDecision();
    return decision.allowed ? null : decision.message;
  });
  readonly allowedActions = computed(() =>
    this.erp.registry.listAllowed(this.tenant(), this.user()),
  );

  // Model adapter & BYOK keys (100% volatile in-memory)
  readonly adapterKind = signal<AdapterKind>('mock');
  readonly geminiApiKey = signal('');
  readonly geminiModel = signal('gemini-3.5-flash-lite');
  readonly openAiBaseUrl = signal('http://localhost:11434/v1');
  readonly openAiModel = signal('qwen2.5:7b');
  readonly openAiApiKey = signal('');
  readonly openAiFormat = signal<OpenAIResponseFormatMode>('json_object');
  readonly modelTestStatus = signal<ModelTestStatus>('idle');
  readonly modelTestMessage = signal<string | null>(null);
  readonly geminiModels = signal<readonly GeminiModelInfo[]>([]);
  readonly geminiFreeOnly = signal(true);
  readonly isLoadingGeminiModels = signal(false);
  readonly geminiModelsError = signal<string | null>(null);
  readonly visibleGeminiModels = computed<readonly GeminiModelInfo[]>(() => {
    const all = this.geminiModels();
    if (all.length === 0) {
      return GEMINI_FREE_PRESET_MODELS;
    }
    if (!this.geminiFreeOnly()) {
      return all;
    }
    const free = all.filter((model) => model.freeTierCandidate);
    return free.length > 0 ? free : all;
  });

  // ERP navigation & reactive views
  readonly activeModule = signal<SidebarViewId>('suppliers');
  private readonly erpVersion = signal(0);

  readonly usersList = computed<readonly DemoUser[]>(() => {
    this.erpVersion();
    return this.erp.services.users.list();
  });
  readonly suppliersList = computed<readonly DemoSupplier[]>(() => {
    this.erpVersion();
    return this.erp.services.suppliers.list();
  });
  readonly salesList = computed<readonly DemoSalesOrder[]>(() => {
    this.erpVersion();
    return this.erp.services.sales.list();
  });
  readonly purchasesList = computed<readonly DemoPurchaseOrder[]>(() => {
    this.erpVersion();
    return this.erp.services.purchases.list();
  });
  readonly productsList = computed<readonly DemoProduct[]>(() => {
    this.erpVersion();
    return this.erp.stores.products.list();
  });

  // Assistant session, draft & metering state
  readonly engineSession = signal<SessionState>(createEmptySession());
  readonly activeDraftView = computed<DraftView | null>(() => {
    const draft = this.engineSession().draft;
    if (draft === null) {
      return null;
    }
    const schema = this.erp.registry.get(draft.actionId);
    return schema !== undefined ? buildDraftView(schema, draft) : null;
  });
  readonly activeActionDescription = computed<string | null>(() => {
    const draft = this.engineSession().draft;
    if (draft === null) {
      return null;
    }
    return this.erp.registry.get(draft.actionId)?.description ?? null;
  });

  readonly messages = signal<readonly ChatMessage[]>([]);
  readonly isAnalyzing = signal(false);
  readonly usageSummary = signal<UsageSummary>(this.meter.summary());
  readonly quotaStatus = computed<QuotaStatus | null>(() => {
    const quota = this.tenant().quota;
    return quota !== undefined ? evaluateQuota(this.usageSummary(), quota) : null;
  });
  readonly isDownloading = signal(false);
  readonly downloadError = signal<string | null>(null);

  setTenantPlan(plan: TenantPlan): void {
    this.labPlanPreset.set(plan === 'LOCKED' ? 'LOCKED' : 'FREE_TIER');
    this.lastDirectTestResult.set(null);
  }

  setLabPlanPreset(preset: LabPlanPreset): void {
    this.labPlanPreset.set(preset);
    this.lastDirectTestResult.set(null);
  }

  selectUserPreset(preset: UserPresetId): void {
    this.selectedUserPreset.set(preset);
    this.customPermissions.set([...PRESET_PERMISSIONS[preset]]);
    this.lastDirectTestResult.set(null);
  }

  togglePermission(permission: Permission): void {
    const current = this.customPermissions();
    if (current.includes(permission)) {
      this.customPermissions.set(current.filter((item) => item !== permission));
    } else {
      this.customPermissions.set([...current, permission]);
    }
    this.lastDirectTestResult.set(null);
  }

  setActiveModule(module: SidebarViewId): void {
    this.activeModule.set(module);
  }

  testDirectServiceCall(module: SidebarViewId): void {
    if (module === 'monitoring') {
      return;
    }
    const ctx = this.buildEngineContext();
    try {
      switch (module) {
        case 'users':
          this.erp.services.users.create(ctx, {
            name: 'Usuario Prueba RBAC',
            email: 'rbac@demo.test',
            role: 'cashier',
          });
          break;
        case 'suppliers':
          this.erp.services.suppliers.create(ctx, {
            name: 'Proveedor Prueba RBAC',
            status: 'active',
            isTaxpayer: false,
            email: 'rbac-prov@demo.test',
          });
          break;
        case 'sales':
          this.erp.services.sales.create(ctx, {
            customer: 'cust-1',
            lines: [{ productId: 'prod-1', quantity: 1 }],
          });
          break;
        case 'purchases':
          this.erp.services.purchases.create(ctx, {
            supplier: 'supp-1',
            lines: [{ productId: 'prod-1', quantity: 1 }],
          });
          break;
        case 'reports':
          this.erp.services.reports.salesReport(ctx, {
            from: '2026-05-01',
            to: '2026-05-31',
          });
          break;
      }
      this.erpVersion.update((v) => v + 1);
      this.lastDirectTestResult.set(
        `200 OK · El servicio simulado permitió la operación en «${module}».`,
      );
    } catch (error) {
      if (error instanceof ForbiddenError) {
        this.lastDirectTestResult.set(`403 Forbidden · ${error.message}`);
        return;
      }
      this.lastDirectTestResult.set('Error inesperado al probar el servicio.');
    }
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim();
    if (trimmed.length === 0 || this.isAnalyzing()) {
      return;
    }

    this.appendMessage({
      id: this.nextMessageId(),
      role: 'user',
      markdown: trimmed,
      kind: 'text',
    });

    const adapterResult = this.buildAdapter();
    if (!adapterResult.ok) {
      this.appendMessage({
        id: this.nextMessageId(),
        role: 'assistant',
        markdown: adapterResult.errorMessage,
        kind: 'error',
      });
      return;
    }

    this.isAnalyzing.set(true);
    let capturedAdapterError: unknown = null;
    try {
      const baseAdapter = adapterResult.adapter;
      const observingAdapter: ModelAdapter = {
        id: baseAdapter.id,
        extract: async (
          request: ExtractionRequest,
          signal?: AbortSignal,
        ): Promise<ExtractionResponse> => {
          try {
            return await baseAdapter.extract(request, signal);
          } catch (error: unknown) {
            capturedAdapterError = error;
            throw error;
          }
        },
      };
      const engine = this.createEngine(observingAdapter);
      const result = await engine.handle(
        { type: 'text', text: trimmed },
        this.engineSession(),
        this.buildEngineContext(),
      );
      this.engineSession.set(result.session);
      this.usageSummary.set(this.meter.summary());
      this.syncActiveModuleFromSession();
      if (capturedAdapterError !== null) {
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: formatModelError(capturedAdapterError),
          kind: 'error',
        });
      } else {
        this.appendTurnMessage(result.turn);
      }
    } catch (error: unknown) {
      this.appendMessage({
        id: this.nextMessageId(),
        role: 'assistant',
        markdown: formatModelError(capturedAdapterError ?? error),
        kind: 'error',
      });
    } finally {
      this.isAnalyzing.set(false);
    }
  }

  async chooseOption(value: QuickValue): Promise<void> {
    const engine = this.createMockEngine();
    const result = await engine.handle(
      { type: 'choice', value },
      this.engineSession(),
      this.buildEngineContext(),
    );
    this.engineSession.set(result.session);
    this.syncActiveModuleFromSession();
    this.appendTurnMessage(result.turn);
  }

  async editDraftSection(
    sectionId: string,
    patch: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const engine = this.createMockEngine();
    const result = await engine.handle(
      { type: 'edit', section: sectionId, patch },
      this.engineSession(),
      this.buildEngineContext(),
    );
    this.engineSession.set(result.session);
    this.appendTurnMessage(result.turn);
  }

  async confirmDraft(): Promise<void> {
    const engine = this.createMockEngine();
    const result = await engine.handle(
      { type: 'confirm' },
      this.engineSession(),
      this.buildEngineContext(),
    );
    this.engineSession.set(result.session);
    if (result.turn.status === 'executed') {
      this.erpVersion.update((v) => v + 1);
    }
    this.appendTurnMessage(result.turn);
  }

  async discardDraft(): Promise<void> {
    const engine = this.createMockEngine();
    const result = await engine.handle(
      { type: 'discard' },
      this.engineSession(),
      this.buildEngineContext(),
    );
    this.engineSession.set(result.session);
    this.appendTurnMessage(result.turn);
  }

  recomputeReport(
    messageId: string,
    range: DateRange,
    assumptions: readonly Assumption[],
  ): void {
    try {
      const updatedReport = this.erp.services.reports.salesReport(
        this.buildEngineContext(),
        range,
        assumptions,
      );
      this.messages.update((current) =>
        current.map((msg) =>
          msg.id === messageId
            ? {
                ...msg,
                report: updatedReport,
                assumptions,
                periodRange: range,
              }
            : msg,
        ),
      );
    } catch (error) {
      if (error instanceof ForbiddenError) {
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**Acceso denegado (403):** ${error.message}`,
          kind: 'error',
        });
      }
    }
  }

  async downloadReport(
    report: TabularReport,
    assumptions: readonly Assumption[],
    formats: readonly ReportExportFormat[],
  ): Promise<void> {
    if (formats.length === 0 || this.isDownloading()) {
      return;
    }
    this.isDownloading.set(true);
    this.downloadError.set(null);
    try {
      const exporter = await import('@erp-intent/report-export');
      const files = await exporter.exportReportFiles({ ...report, assumptions }, formats);
      for (const file of files) {
        this.triggerBrowserDownload(file.filename, file.mimeType, file.content);
      }
    } catch {
      this.downloadError.set('No se pudo generar la descarga en el navegador.');
    } finally {
      this.isDownloading.set(false);
    }
  }

  resetModelConnectionStatus(): void {
    this.modelTestStatus.set('idle');
    this.modelTestMessage.set(null);
  }

  setGeminiFreeOnly(freeOnly: boolean): void {
    this.geminiFreeOnly.set(freeOnly);
    this.syncSelectedGeminiModel(true);
  }

  async loadGeminiModels(): Promise<void> {
    if (this.isLoadingGeminiModels()) {
      return;
    }
    const key = this.geminiApiKey().trim();
    if (key.length === 0) {
      this.geminiModelsError.set('Ingresa tu API key de Gemini para cargar los modelos disponibles.');
      return;
    }

    this.isLoadingGeminiModels.set(true);
    this.geminiModelsError.set(null);
    this.resetModelConnectionStatus();
    try {
      const models = await listGeminiModels({ apiKey: key });
      this.geminiModels.set(models);
      if (models.length === 0) {
        this.geminiModelsError.set('No se encontraron modelos compatibles para esta API key.');
      } else {
        this.syncSelectedGeminiModel(false);
      }
    } catch (error: unknown) {
      this.geminiModelsError.set(formatModelError(error));
    } finally {
      this.isLoadingGeminiModels.set(false);
    }
  }

  private syncSelectedGeminiModel(resetConnection: boolean): void {
    const visible = this.visibleGeminiModels();
    const firstVisible = visible[0];
    if (firstVisible !== undefined && !visible.some((model) => model.id === this.geminiModel())) {
      this.geminiModel.set(firstVisible.id);
      if (resetConnection) {
        this.resetModelConnectionStatus();
      }
    }
  }

  async testModelConnection(): Promise<void> {
    if (this.modelTestStatus() === 'testing') {
      return;
    }

    const adapterResult = this.buildAdapter();
    if (!adapterResult.ok) {
      this.modelTestStatus.set('error');
      this.modelTestMessage.set(adapterResult.errorMessage.replaceAll('**', ''));
      return;
    }

    this.modelTestStatus.set('testing');
    this.modelTestMessage.set(null);
    const startedAt = Date.now();
    try {
      await adapterResult.adapter.extract({
        utterance: 'hola',
        catalog: [],
        locale: 'es',
      });
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      this.modelTestStatus.set('ok');
      this.modelTestMessage.set(`Conexión exitosa · ${elapsedMs} ms`);
    } catch (error: unknown) {
      this.modelTestStatus.set('error');
      this.modelTestMessage.set(formatModelError(error));
    }
  }

  clearSession(): void {
    this.engineSession.set(createEmptySession());
    this.messages.set([]);
    this.geminiApiKey.set('');
    this.openAiApiKey.set('');
    this.downloadError.set(null);
    this.lastDirectTestResult.set(null);
    this.geminiModels.set([]);
    this.geminiModelsError.set(null);
    this.geminiFreeOnly.set(true);
    this.resetModelConnectionStatus();
  }

  resetAllDemoData(): void {
    this.erp.reset();
    this.meter.reset();
    this.usageRecords.set([]);
    this.erpVersion.update((v) => v + 1);
    this.usageSummary.set(this.meter.summary());
    this.clearSession();
  }

  private buildEngineContext(): EngineContext {
    return {
      tenant: this.tenant(),
      user: this.user(),
      now: new Date(),
      zone: 'America/El_Salvador',
    };
  }

  private createMockEngine(): AssistantEngine {
    return this.createEngine(
      new MockModelAdapter({
        rules: this.erp.mockRules,
        ambiguityRules: this.erp.mockAmbiguityRules,
      }),
    );
  }

  private createEngine(adapter: ModelAdapter): AssistantEngine {
    return new AssistantEngine({
      registry: this.erp.registry,
      adapter,
      entities: this.erp.entities,
      meter: this.meter,
      handler: this.erp.handler,
      faqs: this.erp.faqs,
    });
  }

  private buildAdapter():
    | { readonly ok: true; readonly adapter: ModelAdapter }
    | { readonly ok: false; readonly errorMessage: string } {
    switch (this.adapterKind()) {
      case 'mock':
        return {
          ok: true,
          adapter: new MockModelAdapter({
            rules: this.erp.mockRules,
            ambiguityRules: this.erp.mockAmbiguityRules,
          }),
        };
      case 'gemini': {
        const key = this.geminiApiKey().trim();
        if (key.length === 0) {
          return {
            ok: false,
            errorMessage:
              'Ingresa tu **API key de Gemini** en la barra superior para usar ese adaptador (se mantiene solo en memoria).',
          };
        }
        return {
          ok: true,
          adapter: new GeminiModelAdapter({
            apiKey: key,
            model: this.geminiModel().trim() || 'gemini-3.5-flash-lite',
          }),
        };
      }
      case 'openai-compatible': {
        const baseUrl = this.openAiBaseUrl().trim();
        const model = this.openAiModel().trim();
        if (baseUrl.length === 0 || model.length === 0) {
          return {
            ok: false,
            errorMessage:
              'Completa la **URL base** y el **modelo** en la configuración OpenAI-compatible / Ollama.',
          };
        }
        const key = this.openAiApiKey().trim();
        return {
          ok: true,
          adapter: new OpenAICompatibleModelAdapter({
            baseUrl,
            model,
            responseFormat: this.openAiFormat(),
            ...(key.length > 0 ? { apiKey: key } : {}),
          }),
        };
      }
    }
  }

  private syncActiveModuleFromSession(): void {
    const draft = this.engineSession().draft;
    if (draft === null) {
      return;
    }
    const schema = this.erp.registry.get(draft.actionId);
    if (schema !== undefined) {
      this.activeModule.set(schema.module);
    }
  }

  private appendTurnMessage(turn: AssistantTurn): void {
    switch (turn.status) {
      case 'needs_choice':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `${turn.message}${turn.draft !== null ? formatDraftBullets(turn.draft) : ''}`,
          kind: 'choice',
          options: turn.options,
        });
        break;
      case 'ambiguous':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**Necesito confirmar un dato:** ${turn.message}`,
          kind: 'ambiguous',
          options: turn.options,
        });
        break;
      case 'missing_fields':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `${turn.message}${formatDraftBullets(turn.draft)}`,
          kind: 'missing',
        });
        break;
      case 'ready_to_confirm':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**Borrador listo:** ${turn.message}${formatDraftBullets(turn.draft)}`,
          kind: 'ready',
        });
        break;
      case 'query_result': {
        this.activeModule.set('reports');
        const report = isTabularReport(turn.data) ? turn.data : undefined;
        const fromAssumption = turn.assumptions.find((a) => a.key === 'from')?.value;
        const toAssumption = turn.assumptions.find((a) => a.key === 'to')?.value;
        const periodRange =
          fromAssumption !== undefined && toAssumption !== undefined
            ? { from: fromAssumption, to: toAssumption }
            : undefined;
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**${report?.title ?? 'Resultado de consulta'}** — ${turn.message}`,
          kind: 'query_result',
          ...(report !== undefined ? { report } : {}),
          assumptions: turn.assumptions,
          ...(periodRange !== undefined ? { periodRange } : {}),
        });
        break;
      }
      case 'executed':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**${turn.message}**\n\nRegistro guardado en el módulo activo de la sesión.`,
          kind: 'executed',
        });
        break;
      case 'forbidden':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**Acceso denegado (403):** ${turn.message}`,
          kind: 'error',
        });
        break;
      case 'quota_exceeded':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: `**Límite de cuota alcanzado (429):** ${turn.message}`,
          kind: 'error',
        });
        break;
      case 'not_understood':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: turn.message,
          kind: 'error',
          ...(turn.suggestions !== undefined && turn.suggestions.length > 0
            ? { suggestions: turn.suggestions }
            : {}),
        });
        break;
      case 'info':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: turn.message,
          kind: 'text',
          ...(turn.suggestions !== undefined && turn.suggestions.length > 0
            ? { suggestions: turn.suggestions }
            : {}),
        });
        break;
      case 'discarded':
        this.appendMessage({
          id: this.nextMessageId(),
          role: 'assistant',
          markdown: turn.message,
          kind: 'discarded',
        });
        break;
    }
  }

  private appendMessage(msg: ChatMessage): void {
    this.messages.update((current) => [...current, msg]);
  }

  private nextMessageId(): string {
    this.messageSeq += 1;
    return `msg-${this.messageSeq}`;
  }

  private triggerBrowserDownload(
    filename: string,
    mimeType: string,
    content: Uint8Array | string,
  ): void {
    let blobPart: BlobPart;
    if (typeof content === 'string') {
      blobPart = content;
    } else {
      const buffer = new ArrayBuffer(content.byteLength);
      new Uint8Array(buffer).set(content);
      blobPart = buffer;
    }
    const blob = new Blob([blobPart], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
}
