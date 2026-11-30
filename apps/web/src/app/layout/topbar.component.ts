import { Component, inject, signal } from '@angular/core';
import { PERMISSIONS, type Permission } from '@erp-intent/core';
import type { OpenAIResponseFormatMode } from '@erp-intent/adapter-openai-compatible';
import {
  AssistantSessionStore,
  type AdapterKind,
  type LabPlanPreset,
  type UserPresetId,
} from '../core/session.store';

const PERMISSION_LABELS: Readonly<Record<Permission, string>> = {
  'assistant.access': 'Acceso asistente',
  'users.create': 'Crear usuarios',
  'suppliers.create': 'Crear proveedores',
  'sales.create': 'Crear ventas',
  'purchases.create': 'Crear compras',
  'reports.view': 'Ver reportes',
};

@Component({
  selector: 'app-topbar',
  standalone: true,
  template: `
    <header class="topbar">
      <div class="topbar-main">
        <div class="brand">
          <span>Asistente ERP</span>
          <span
            class="badge"
            [class.badge-locked]="store.tenantPlan() === 'LOCKED'"
          >
            {{ planBadgeLabel() }}
          </span>
        </div>

        <div class="lab-controls">
          <label class="lab-field">
            Access Lab · Empresa:
            <select
              aria-label="Plan de empresa"
              [value]="store.labPlanPreset()"
              (change)="onPlanChange($event)"
            >
              <option value="FREE_TIER">Demo S.A. · Plan Gratuito (5 créditos)</option>
              <option value="PAY_AS_YOU_GO">Demo S.A. · Pago por uso (5 incl. + $0.01/cr.)</option>
              <option value="LOCKED">Nueva Empresa (LOCKED)</option>
            </select>
          </label>

          <label class="lab-field">
            Usuario:
            <select
              aria-label="Usuario"
              [value]="store.selectedUserPreset()"
              (change)="onUserPresetChange($event)"
            >
              <option value="admin">Ana (Admin — todos los permisos)</option>
              <option value="cashier">Carlos (Caja — ventas y reportes)</option>
              <option value="guest">Invitado (sin assistant.access)</option>
            </select>
          </label>

          <button
            type="button"
            class="btn-link"
            (click)="showPermissions.set(!showPermissions())"
          >
            {{ showPermissions() ? 'Ocultar permisos' : 'Permisos RBAC' }}
          </button>

          <label class="lab-field">
            Modelo:
            <select
              aria-label="Adaptador de modelo"
              [value]="store.adapterKind()"
              (change)="onAdapterChange($event)"
            >
              <option value="mock">Mock (sin API key)</option>
              <option value="gemini">Google Gemini (BYOK)</option>
              <option value="openai-compatible">OpenAI-compatible / Ollama</option>
            </select>
          </label>

          @if (store.adapterKind() !== 'mock') {
            <button
              type="button"
              class="btn-link"
              (click)="showModelConfig.set(!showModelConfig())"
            >
              {{ showModelConfig() ? 'Ocultar credenciales' : 'Configurar modelo' }}
            </button>
          }
        </div>

        <button
          type="button"
          class="meter-pill"
          [class.meter-pill-danger]="store.quotaStatus()?.exceeded === true"
          aria-label="Medición anónima y límite de uso"
          (click)="showUsageDetails.set(!showUsageDetails())"
        >
          @if (store.quotaStatus(); as q) {
            @if (q.billingMode === 'FREE_TIER') {
              <span>
                Créditos: <strong>{{ q.usedCredits }}/{{ q.includedCredits }}</strong>
                ({{ q.percentUsed }}%) · Gratis
              </span>
              <span class="quota-bar" aria-hidden="true">
                <span
                  class="quota-fill"
                  [class.quota-warn]="q.percentUsed >= 80 && !q.exceeded"
                  [class.quota-danger]="q.exceeded"
                  [style.width.%]="q.percentUsed"
                ></span>
              </span>
            } @else {
              <span>
                Créditos: <strong>{{ q.usedCredits }}</strong>
                ({{ q.overageCredits }} extra · \${{ q.estimatedOverageUsd.toFixed(2) }}) · Pago por uso
              </span>
            }
          } @else {
            <span>
              Créditos: <strong>{{ store.usageSummary().credits }}</strong> · Bloqueado
            </span>
          }
          <span>{{ showUsageDetails() ? '▴' : '▾' }}</span>
        </button>
      </div>

      @if (showUsageDetails()) {
        <div class="subbar">
          <span class="subbar-label">Monitor de consumo SaaS (anónimo):</span>
          <span class="usage-chip">
            Solicitudes: <strong>{{ store.usageSummary().requests }}</strong>
          </span>
          <span class="usage-chip">
            Tokens: <strong>{{ store.usageSummary().inputTokens }}</strong> ent. /
            <strong>{{ store.usageSummary().outputTokens }}</strong> sal.
          </span>
          @if (store.quotaStatus(); as q) {
            @if (q.billingMode === 'FREE_TIER') {
              <span class="usage-chip">
                Restantes gratis: <strong>{{ q.remainingIncludedCredits }}</strong>
              </span>
            } @else {
              <span class="usage-chip">
                Incluidos: <strong>{{ q.includedCredits }}</strong> · Extra:
                <strong>{{ q.overageCredits }}</strong> (\${{ q.estimatedOverageUsd.toFixed(2) }} USD)
              </span>
            }
          }
          @for (entry of usageByActionEntries(); track entry.actionId) {
            <span class="usage-chip">
              {{ entry.actionId }}: {{ entry.requests }} sol. ({{ entry.credits }} cr.)
            </span>
          }
        </div>
      }

      @if (showPermissions()) {
        <div class="subbar">
          <span class="subbar-label">Permisos activos del usuario:</span>
          <div class="perm-list">
            @for (perm of allPermissions; track perm) {
              <label class="perm-chip">
                <input
                  type="checkbox"
                  [checked]="store.customPermissions().includes(perm)"
                  (change)="store.togglePermission(perm)"
                />
                <span>{{ permissionLabel(perm) }}</span>
              </label>
            }
          </div>
        </div>
      }

      @if (showModelConfig() && store.adapterKind() === 'gemini') {
        <div class="subbar">
          <span class="subbar-label">Gemini (solo memoria de sesión):</span>
          <label class="lab-field">
            API Key:
            <input
              type="password"
              placeholder="AIza..."
              [value]="store.geminiApiKey()"
              (input)="onGeminiApiKeyInput($event)"
            />
          </label>
          <button
            type="button"
            class="btn-link"
            [disabled]="store.isLoadingGeminiModels()"
            (click)="onLoadGeminiModels()"
          >
            {{ store.isLoadingGeminiModels() ? 'Cargando...' : 'Cargar modelos' }}
          </button>
          <label class="lab-field">
            Modelo:
            <input
              type="text"
              class="model-combobox"
              list="gemini-model-options"
              aria-label="Modelo de Gemini"
              placeholder="Selecciona o escribe un modelo"
              [value]="store.geminiModel()"
              (input)="onGeminiModelInput($event)"
            />
            <datalist id="gemini-model-options">
              @for (model of store.visibleGeminiModels(); track model.id) {
                <option [value]="model.id">{{ model.displayName }}</option>
              }
            </datalist>
          </label>
          @if (store.geminiModels().length > 0) {
            <label class="perm-chip">
              <input
                type="checkbox"
                [checked]="store.geminiFreeOnly()"
                (change)="onGeminiFreeOnlyChange($event)"
              />
              <span>Solo candidatos Free Tier</span>
            </label>
          }
          <button
            type="button"
            class="btn-link"
            [disabled]="store.modelTestStatus() === 'testing'"
            (click)="onTestConnection()"
          >
            {{ store.modelTestStatus() === 'testing' ? 'Probando...' : 'Probar conexión' }}
          </button>
          @if (store.geminiModelsError(); as modelsError) {
            <span class="test-status test-status-error" role="status" aria-live="polite">
              {{ modelsError }}
            </span>
          }
          @if (store.modelTestMessage(); as testMessage) {
            <span
              class="test-status"
              [class.test-status-ok]="store.modelTestStatus() === 'ok'"
              [class.test-status-error]="store.modelTestStatus() === 'error'"
              role="status"
              aria-live="polite"
            >
              {{ testMessage }}
            </span>
          }
        </div>
      }

      @if (showModelConfig() && store.adapterKind() === 'openai-compatible') {
        <div class="subbar">
          <span class="subbar-label">OpenAI / Groq / Ollama (solo memoria):</span>
          <label class="lab-field">
            URL base:
            <input
              type="text"
              [value]="store.openAiBaseUrl()"
              (input)="onOpenAiBaseUrlInput($event)"
            />
          </label>
          <label class="lab-field">
            Modelo:
            <input
              type="text"
              [value]="store.openAiModel()"
              (input)="onOpenAiModelInput($event)"
            />
          </label>
          <label class="lab-field">
            API Key (opcional):
            <input
              type="password"
              placeholder="Opcional en Ollama"
              [value]="store.openAiApiKey()"
              (input)="onOpenAiApiKeyInput($event)"
            />
          </label>
          <label class="lab-field">
            Formato:
            <select [value]="store.openAiFormat()" (change)="onOpenAiFormatChange($event)">
              <option value="json_object">json_object (Ollama)</option>
              <option value="json_schema">json_schema estricto</option>
            </select>
          </label>
          <button
            type="button"
            class="btn-link"
            [disabled]="store.modelTestStatus() === 'testing'"
            (click)="onTestConnection()"
          >
            {{ store.modelTestStatus() === 'testing' ? 'Probando...' : 'Probar conexión' }}
          </button>
          @if (store.modelTestMessage(); as testMessage) {
            <span
              class="test-status"
              [class.test-status-ok]="store.modelTestStatus() === 'ok'"
              [class.test-status-error]="store.modelTestStatus() === 'error'"
              role="status"
              aria-live="polite"
            >
              {{ testMessage }}
            </span>
          }
        </div>
      }
    </header>
  `,
  styles: `
    .topbar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 10px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .topbar-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .brand {
      font-weight: 700;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ok-bg);
      color: var(--ok-text);
    }
    .badge-locked {
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .lab-controls {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .lab-field {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .lab-field select,
    .lab-field input {
      padding: 4px 8px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
      color: var(--text);
      font-size: 12px;
    }
    .btn-link {
      border: 1px solid var(--border);
      background: var(--surface-muted);
      color: var(--primary);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .model-combobox {
      min-width: 210px;
    }
    .btn-link:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .test-status {
      font-size: 12px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 999px;
    }
    .test-status-ok {
      background: var(--ok-bg);
      color: var(--ok-text);
    }
    .test-status-error {
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .meter-pill {
      font-size: 12px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      padding: 5px 10px;
      border-radius: 999px;
      color: var(--text-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .meter-pill-danger {
      border-color: var(--danger-border);
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .meter-pill strong {
      color: var(--text);
    }
    .quota-bar {
      width: 48px;
      height: 6px;
      border-radius: 999px;
      background: var(--border);
      overflow: hidden;
      display: inline-block;
    }
    .quota-fill {
      display: block;
      height: 100%;
      background: var(--ok-text);
    }
    .quota-warn {
      background: var(--warn-border);
    }
    .quota-danger {
      background: var(--danger-text);
    }
    .usage-chip {
      font-size: 12px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface-muted);
      color: var(--text-muted);
    }
    .usage-chip strong {
      color: var(--text);
    }
    .subbar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }
    .subbar-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-muted);
    }
    .perm-list {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .perm-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface-muted);
      cursor: pointer;
    }
  `,
})
export class TopbarComponent {
  readonly store = inject(AssistantSessionStore);
  readonly allPermissions = PERMISSIONS;
  readonly showPermissions = signal(false);
  readonly showModelConfig = signal(false);
  readonly showUsageDetails = signal(false);

  planBadgeLabel(): string {
    switch (this.store.labPlanPreset()) {
      case 'FREE_TIER':
        return 'Gratis';
      case 'PAY_AS_YOU_GO':
        return 'Pago por uso';
      case 'LOCKED':
        return 'LOCKED';
    }
  }

  usageByActionEntries(): readonly {
    readonly actionId: string;
    readonly requests: number;
    readonly credits: number;
  }[] {
    return Object.entries(this.store.usageSummary().byAction).map(([actionId, stats]) => ({
      actionId,
      requests: stats.requests,
      credits: stats.credits,
    }));
  }

  permissionLabel(permission: Permission): string {
    return PERMISSION_LABELS[permission];
  }

  readInputValue(event: Event): string {
    const target = event.target;
    return target instanceof HTMLInputElement ? target.value : '';
  }

  onPlanChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      const value = target.value;
      const preset: LabPlanPreset =
        value === 'PAY_AS_YOU_GO' || value === 'LOCKED' ? value : 'FREE_TIER';
      this.store.setLabPlanPreset(preset);
    }
  }

  onUserPresetChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      const value = target.value;
      const preset: UserPresetId =
        value === 'cashier' || value === 'guest' ? value : 'admin';
      this.store.selectUserPreset(preset);
    }
  }

  onAdapterChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      const value = target.value;
      const kind: AdapterKind =
        value === 'gemini' || value === 'openai-compatible' ? value : 'mock';
      this.store.adapterKind.set(kind);
      this.store.resetModelConnectionStatus();
      this.showModelConfig.set(kind !== 'mock');
    }
  }

  onGeminiApiKeyInput(event: Event): void {
    const value = this.readInputValue(event);
    this.store.geminiApiKey.set(value);
    this.store.geminiModelsError.set(null);
    if (value.trim().length === 0) {
      this.store.geminiModels.set([]);
    }
    this.store.resetModelConnectionStatus();
  }

  onLoadGeminiModels(): void {
    void this.store.loadGeminiModels();
  }

  onGeminiFreeOnlyChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.store.setGeminiFreeOnly(target.checked);
    }
  }

  onGeminiModelInput(event: Event): void {
    this.store.geminiModel.set(this.readInputValue(event));
    this.store.resetModelConnectionStatus();
  }

  onOpenAiBaseUrlInput(event: Event): void {
    this.store.openAiBaseUrl.set(this.readInputValue(event));
    this.store.resetModelConnectionStatus();
  }

  onOpenAiModelInput(event: Event): void {
    this.store.openAiModel.set(this.readInputValue(event));
    this.store.resetModelConnectionStatus();
  }

  onOpenAiApiKeyInput(event: Event): void {
    this.store.openAiApiKey.set(this.readInputValue(event));
    this.store.resetModelConnectionStatus();
  }

  onOpenAiFormatChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      const mode: OpenAIResponseFormatMode =
        target.value === 'json_schema' ? 'json_schema' : 'json_object';
      this.store.openAiFormat.set(mode);
      this.store.resetModelConnectionStatus();
    }
  }

  onTestConnection(): void {
    void this.store.testModelConnection();
  }
}
