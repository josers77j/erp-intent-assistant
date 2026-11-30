import { Component, inject, signal } from '@angular/core';
import {
  formatDraftFieldValue,
  type DraftFieldView,
  type DraftSectionView,
} from '@erp-intent/core';
import { AssistantSessionStore } from '../core/session.store';

@Component({
  selector: 'app-draft-panel',
  standalone: true,
  template: `
    <aside class="draft-pane">
      @if (store.activeDraftView(); as draftView) {
        <div>
          <div class="draft-header">
            <h2>Borrador activo</h2>
            <span class="draft-sub">
              {{ store.activeActionDescription() ?? 'Edita secciones manualmente o por chat' }}
            </span>
          </div>

          @if (
            draftView.evaluation.missingFields.length > 0 ||
            draftView.evaluation.invalidFields.length > 0 ||
            draftView.evaluation.pendingRule !== null
          ) {
            <div class="missing-box">
              @if (draftView.evaluation.pendingRule; as rule) {
                <div><strong>Pendiente:</strong> {{ rule.question }}</div>
              }
              @if (draftView.evaluation.missingFields.length > 0) {
                <div>
                  <strong>Faltan:</strong>
                  {{ missingLabels(draftView.sections).join(', ') }}
                </div>
              }
              @for (issue of draftView.evaluation.invalidFields; track issue.field) {
                <div>
                  <strong>{{ fieldLabel(draftView.sections, issue.field) }}:</strong>
                  {{ issue.message }}
                  @if (issue.example; as example) {
                    <span> Ejemplo válido: <code>{{ example }}</code></span>
                  }
                </div>
              }
            </div>
          }

          @for (section of draftView.sections; track section.id) {
            <div class="section-card">
              <div class="section-head">
                <span>{{ section.label }}</span>
                <button
                  type="button"
                  class="edit-link"
                  (click)="toggleSectionEdit(section)"
                >
                  {{ editingSectionId() === section.id ? 'Cerrar' : 'Editar' }}
                </button>
              </div>

              @if (editingSectionId() === section.id) {
                <div class="section-editor">
                  @for (field of section.fields; track field.key) {
                    @if (field.type !== 'entityRef' && field.type !== 'lineItems' && field.type !== 'dateRange') {
                      <label class="edit-field">
                        <span>{{ field.label }}</span>
                        @if (field.type === 'boolean') {
                          <select
                            [value]="booleanString(sectionPatch()[field.key])"
                            (change)="setPatchField(field.key, readSelectBoolean($event))"
                          >
                            <option value="">Sin definir</option>
                            <option value="true">Sí</option>
                            <option value="false">No</option>
                          </select>
                        } @else if (field.type === 'enum' && field.enumValues && field.enumValues.length > 0) {
                          <select
                            [value]="stringValue(sectionPatch()[field.key])"
                            (change)="setPatchField(field.key, readSelectString($event))"
                          >
                            <option value="">Sin definir</option>
                            @for (option of field.enumValues; track option.value) {
                              <option [value]="option.value">{{ option.label }}</option>
                            }
                          </select>
                        } @else {
                          <input
                            [type]="field.type === 'email' ? 'email' : 'text'"
                            [placeholder]="field.example ? 'Ej.: ' + field.example : ''"
                            [value]="stringValue(sectionPatch()[field.key])"
                            (input)="setPatchField(field.key, readInput($event))"
                          />
                        }
                      </label>
                    }
                  }
                  <button
                    type="button"
                    class="btn-save-section"
                    (click)="saveSection(section.id)"
                  >
                    Guardar sección (0 créditos)
                  </button>
                </div>
              } @else {
                @for (field of section.fields; track field.key) {
                  <div class="field-row" [class.field-missing]="field.missing">
                    <span class="field-label">{{ field.label }}</span>
                    <span>{{ displayFieldValue(field) }}</span>
                  </div>
                }
              }
            </div>
          }
        </div>

        <div class="draft-actions">
          <button
            type="button"
            class="btn-confirm"
            [disabled]="!draftView.evaluation.isComplete"
            (click)="store.confirmDraft()"
          >
            Confirmar y crear
          </button>
          <button type="button" class="btn-discard" (click)="store.discardDraft()">
            Descartar
          </button>
        </div>
      } @else {
        <div>
          <div class="draft-header">
            <h2>{{ moduleTitle() }}</h2>
            <span class="draft-sub">Estado en memoria del ERP simulado</span>
          </div>

          @switch (store.activeModule()) {
            @case ('users') {
              <ul class="erp-list">
                @for (u of store.usersList(); track u.id) {
                  <li>
                    <strong>{{ u.name }}</strong>
                    <span>{{ u.email }} · {{ roleLabel(u.role) }}</span>
                  </li>
                }
              </ul>
            }
            @case ('suppliers') {
              <ul class="erp-list">
                @for (s of store.suppliersList(); track s.id) {
                  <li>
                    <strong>{{ s.name }}</strong>
                    <span>
                      {{ s.email }} · {{ s.status === 'active' ? 'Activo' : 'Inactivo' }} ·
                      {{ s.isTaxpayer ? 'Contribuyente' : 'No contribuyente' }}
                    </span>
                  </li>
                }
              </ul>
            }
            @case ('sales') {
              <ul class="erp-list">
                @for (so of store.salesList(); track so.id) {
                  <li>
                    <strong>{{ so.code }} · {{ so.customerName }}</strong>
                    <span>{{ so.date }} · \${{ so.total.toFixed(2) }}</span>
                  </li>
                }
              </ul>
            }
            @case ('purchases') {
              <ul class="erp-list">
                @for (po of store.purchasesList(); track po.id) {
                  <li>
                    <strong>{{ po.code }} · {{ po.supplierName }}</strong>
                    <span>{{ po.date }} · \${{ po.total.toFixed(2) }}</span>
                  </li>
                }
              </ul>
            }
            @case ('reports') {
              <p class="erp-hint">
                Pide en el chat por ejemplo: <em>«necesito el reporte de ventas de mayo»</em>.
              </p>
              <div class="draft-header">
                <h2>Catálogo de productos</h2>
              </div>
              <ul class="erp-list">
                @for (p of store.productsList(); track p.id) {
                  <li>
                    <strong>{{ p.name }} ({{ p.code }})</strong>
                    <span>\${{ p.unitPrice.toFixed(2) }} · Stock: {{ p.stock }}</span>
                  </li>
                }
              </ul>
            }
            @case ('monitoring') {
              <div class="monitor-banner">
                <strong>Vista del proveedor SaaS</strong>
                <span>100% anónimo: registra métricas y costos sin prompts ni datos del ERP.</span>
              </div>

              @if (store.quotaStatus(); as q) {
                <div class="kpi-grid">
                  <div class="kpi-card">
                    <span>Plan activo</span>
                    <strong>{{ q.billingMode === 'FREE_TIER' ? 'Plan Gratuito' : 'Pago por uso' }}</strong>
                  </div>
                  <div class="kpi-card">
                    <span>Créditos</span>
                    <strong>
                      @if (q.billingMode === 'FREE_TIER') {
                        {{ q.usedCredits }}/{{ q.includedCredits }} ({{ q.percentUsed }}%)
                      } @else {
                        {{ q.usedCredits }} ({{ q.overageCredits }} extra)
                      }
                    </strong>
                  </div>
                  <div class="kpi-card">
                    <span>Solicitudes / Tokens</span>
                    <strong>
                      {{ store.usageSummary().requests }} ·
                      {{ store.usageSummary().inputTokens + store.usageSummary().outputTokens }} tok.
                    </strong>
                  </div>
                  <div class="kpi-card">
                    <span>Costo extra estimado</span>
                    <strong>\${{ q.estimatedOverageUsd.toFixed(2) }} USD</strong>
                  </div>
                </div>
              } @else {
                <div class="missing-box">
                  Empresa bloqueada (<code>LOCKED</code>). Activa Plan Gratuito o Pago por uso en el Access Lab.
                </div>
              }

              <div class="section-card">
                <div class="section-head">
                  <span>Consumo por acción</span>
                </div>
                @if (byActionEntries().length === 0) {
                  <p class="erp-hint">Aún no hay llamadas facturables registradas en la sesión.</p>
                } @else {
                  <ul class="erp-list">
                    @for (entry of byActionEntries(); track entry.actionId) {
                      <li>
                        <strong>{{ entry.actionId }}</strong>
                        <span>{{ entry.requests }} solicitud(es) · {{ entry.credits }} crédito(s)</span>
                      </li>
                    }
                  </ul>
                }
              </div>

              <div class="section-card">
                <div class="section-head">
                  <span>Eventos anónimos en vivo</span>
                </div>
                @if (store.usageRecords().length === 0) {
                  <p class="erp-hint">Envía una instrucción a la IA para ver el registro de uso.</p>
                } @else {
                  <ul class="erp-list">
                    @for (rec of store.usageRecords(); track rec.requestKey) {
                      <li>
                        <strong>
                          {{ rec.actionId ?? 'desconocida' }} · {{ rec.credits }} cr.
                        </strong>
                        <span>
                          {{ formatRecordTime(rec.at) }} · {{ rec.tenantId }} ·
                          {{ rec.inputTokens }} ent. / {{ rec.outputTokens }} sal. ·
                          #{{ rec.requestKey.slice(0, 8) }}
                        </span>
                      </li>
                    }
                  </ul>
                }
              </div>
            }
          }
        </div>
      }
    </aside>
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }
    .draft-pane {
      background: var(--surface);
      border-left: 1px solid var(--border);
      padding: 16px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow-y: auto;
      height: 100%;
    }
    .draft-header {
      border-bottom: 1px solid var(--border);
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .draft-header h2 {
      margin: 0 0 4px;
      font-size: 15px;
    }
    .draft-sub {
      font-size: 12px;
      color: var(--text-muted);
    }
    .section-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
    }
    .edit-link {
      border: none;
      background: transparent;
      color: var(--primary);
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
    }
    .field-row {
      display: flex;
      justify-content: space-between;
      padding: 3px 0;
      font-size: 13px;
      gap: 8px;
    }
    .field-label {
      color: var(--text-muted);
    }
    .field-missing {
      color: var(--warn-text);
    }
    .missing-box {
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-text);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 12px;
      margin-bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .section-editor {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .edit-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .edit-field input,
    .edit-field select {
      padding: 5px 8px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 13px;
      color: var(--text);
    }
    .btn-save-section {
      padding: 6px 10px;
      border: none;
      border-radius: 6px;
      background: var(--primary);
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .draft-actions {
      display: flex;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .btn-confirm {
      flex: 1;
      padding: 9px 12px;
      border: none;
      border-radius: 8px;
      background: var(--primary);
      color: #ffffff;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-confirm:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .btn-discard {
      padding: 9px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      color: var(--text);
      cursor: pointer;
    }
    .erp-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .erp-list li {
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface-muted);
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 12px;
    }
    .erp-list li span {
      color: var(--text-muted);
    }
    .erp-hint {
      font-size: 13px;
      color: var(--text-muted);
      margin-bottom: 14px;
    }
    .monitor-banner {
      background: var(--primary-soft);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-bottom: 12px;
    }
    .monitor-banner span {
      color: var(--text-muted);
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .kpi-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      background: var(--surface-muted);
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 11px;
      color: var(--text-muted);
    }
    .kpi-card strong {
      font-size: 12px;
      color: var(--text);
    }
  `,
})
export class DraftPanelComponent {
  readonly store = inject(AssistantSessionStore);
  readonly editingSectionId = signal<string | null>(null);
  readonly sectionPatch = signal<Readonly<Record<string, unknown>>>({});

  moduleTitle(): string {
    switch (this.store.activeModule()) {
      case 'users':
        return 'Usuarios registrados';
      case 'suppliers':
        return 'Proveedores registrados';
      case 'purchases':
        return 'Órdenes de compra';
      case 'sales':
        return 'Órdenes de venta';
      case 'reports':
        return 'Reportes disponibles';
      case 'monitoring':
        return 'Monitor de uso IA (SaaS)';
    }
  }

  byActionEntries(): readonly {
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

  formatRecordTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString('es-SV', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  missingLabels(sections: readonly DraftSectionView[]): readonly string[] {
    const labels: string[] = [];
    for (const section of sections) {
      for (const field of section.fields) {
        if (field.missing) {
          labels.push(field.label);
        }
      }
    }
    return labels;
  }

  fieldLabel(sections: readonly DraftSectionView[], key: string): string {
    for (const section of sections) {
      const match = section.fields.find((field) => field.key === key);
      if (match !== undefined) {
        return match.label;
      }
    }
    return key;
  }

  displayFieldValue(field: DraftFieldView): string {
    return formatDraftFieldValue(field);
  }

  roleLabel(role: string): string {
    switch (role) {
      case 'admin':
        return 'Administrador';
      case 'cashier':
        return 'Caja';
      case 'seller':
        return 'Vendedor';
      default:
        return role;
    }
  }

  toggleSectionEdit(section: DraftSectionView): void {
    if (this.editingSectionId() === section.id) {
      this.editingSectionId.set(null);
      return;
    }
    const initial: Record<string, unknown> = {};
    for (const field of section.fields) {
      if (field.value !== undefined) {
        initial[field.key] = field.value;
      }
    }
    this.sectionPatch.set(initial);
    this.editingSectionId.set(section.id);
  }

  setPatchField(key: string, value: unknown): void {
    this.sectionPatch.update((prev) => ({ ...prev, [key]: value }));
  }

  stringValue(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  }

  booleanString(value: unknown): string {
    if (value === true) {
      return 'true';
    }
    if (value === false) {
      return 'false';
    }
    return '';
  }

  readInput(event: Event): string {
    const target = event.target;
    return target instanceof HTMLInputElement ? target.value : '';
  }

  readSelectString(event: Event): string | undefined {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return undefined;
    }
    return target.value.length > 0 ? target.value : undefined;
  }

  readSelectBoolean(event: Event): boolean | undefined {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return undefined;
    }
    if (target.value === 'true') {
      return true;
    }
    if (target.value === 'false') {
      return false;
    }
    return undefined;
  }

  async saveSection(sectionId: string): Promise<void> {
    await this.store.editDraftSection(sectionId, this.sectionPatch());
    this.editingSectionId.set(null);
  }
}
