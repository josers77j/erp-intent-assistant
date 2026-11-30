import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { Assumption, DateRange, ModuleId, QuickValue } from '@erp-intent/core';
import type { TabularReport } from '@erp-intent/demo-erp';
import type { ReportExportFormat } from '@erp-intent/report-export';
import { MarkdownPipe } from '../core/markdown.pipe';
import { AssistantSessionStore, type ChatMessage } from '../core/session.store';

const MODULE_PLACEHOLDER_LABELS: Readonly<Record<ModuleId, string>> = {
  suppliers: 'proveedor',
  sales: 'venta',
  purchases: 'compra',
  users: 'usuario',
  reports: 'reporte',
};

@Component({
  selector: 'app-chat-panel',
  standalone: true,
  imports: [MarkdownPipe],
  template: `
    <section class="chat-pane">
      @if (store.messages().length === 0) {
        <div class="welcome">
          <h2>Asistente ERP en lenguaje natural</h2>
          <p>
            Escribe instrucciones en cualquier orden. Nunca guarda a ciegas: confirma datos
            fiscales, desambigua productos y muestra supuestos editables.
          </p>
          <div class="examples">
            @for (prompt of examplePrompts(); track prompt) {
              <button type="button" class="example-chip" (click)="runExample(prompt)">
                {{ prompt }}
              </button>
            }
          </div>
        </div>
      }

      <div class="chat-messages" #messagesContainer>
        @for (msg of store.messages(); track msg.id) {
          <div class="msg" [class.user]="msg.role === 'user'" [class.assistant]="msg.role === 'assistant'">
            @if (msg.role === 'user') {
              <div class="bubble">{{ msg.markdown }}</div>
            } @else {
              <div class="card">
                <div class="md-body" [innerHTML]="displayedMarkdown(msg) | markdown"></div>
                @if (isMessageTyping(msg.id)) {
                  <span class="typing-cursor" aria-hidden="true">▍</span>
                }

                @if (!isMessageTyping(msg.id) && msg.options && msg.options.length > 0) {
                  <div class="quick-row reveal-in">
                    @for (opt of msg.options; track opt.value) {
                      <button
                        type="button"
                        [class]="msg.kind === 'ambiguous' ? 'btn-option' : 'btn-chip'"
                        (click)="store.chooseOption(opt.value)"
                      >
                        {{ opt.label }}
                      </button>
                    }
                  </div>
                }

                @if (!isMessageTyping(msg.id) && msg.suggestions && msg.suggestions.length > 0) {
                  <div class="quick-row reveal-in">
                    @for (sug of msg.suggestions; track sug.value) {
                      <button
                        type="button"
                        class="btn-chip"
                        (click)="runExample(stringSuggestion(sug.value))"
                      >
                        {{ sug.label }}
                      </button>
                    }
                  </div>
                }

                @if (!isMessageTyping(msg.id) && msg.report; as report) {
                  <div class="report-block reveal-in">
                    <div class="report-head">
                      <span class="report-meta">
                        {{ report.summary.rowCount }} registro(s) · Total:
                        <strong>\${{ report.summary.totalAmount.toFixed(2) }}</strong>
                      </span>
                      <button
                        type="button"
                        class="btn-download-toggle"
                        (click)="toggleDownloadMenu(msg.id)"
                      >
                        Descargar ▾
                      </button>
                    </div>

                    @if (msg.assumptions && msg.assumptions.length > 0) {
                      <div class="chips-bar">
                        @for (chip of msg.assumptions; track chip.key) {
                          <button
                            type="button"
                            class="assumption-chip"
                            [class.chip-warn]="chip.warning !== undefined"
                            [title]="chip.warning ?? 'Haz clic para editar'"
                            (click)="openAssumptionEditor(msg.id, msg.periodRange, msg.assumptions)"
                          >
                            {{ chip.label }}: {{ chip.display }} ✎
                          </button>
                        }
                      </div>
                    }

                    @if (editingReportId() === msg.id) {
                      <div class="assumption-editor">
                        <label>
                          Desde:
                          <input
                            type="date"
                            [value]="editFrom()"
                            (input)="editFrom.set(readValue($event))"
                          />
                        </label>
                        <label>
                          Hasta:
                          <input
                            type="date"
                            [value]="editTo()"
                            (input)="editTo.set(readValue($event))"
                          />
                        </label>
                        <button
                          type="button"
                          class="btn-download-primary"
                          (click)="applyAssumptionEdit(msg.id)"
                        >
                          Aplicar (0 créditos)
                        </button>
                        <button
                          type="button"
                          class="btn-download-toggle"
                          (click)="editingReportId.set(null)"
                        >
                          Cancelar
                        </button>
                      </div>
                    }

                    <table>
                      <thead>
                        <tr>
                          @for (col of report.columns; track col.key) {
                            <th>{{ col.label }}</th>
                          }
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of report.rows; track $index) {
                          <tr>
                            @for (col of report.columns; track col.key) {
                              <td>{{ formatCell(row[col.key], col.format) }}</td>
                            }
                          </tr>
                        } @empty {
                          <tr>
                            <td [attr.colspan]="report.columns.length" class="empty-cell">
                              Sin ventas registradas en ese período.
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>

                    @if (openDownloadId() === msg.id) {
                      <div class="download-menu">
                        <div class="download-options">
                          <label class="check-item">
                            <input
                              type="checkbox"
                              [checked]="isFormatSelected('xlsx')"
                              (change)="toggleFormat('xlsx')"
                            />
                            Excel (.xlsx)
                          </label>
                          <label class="check-item">
                            <input
                              type="checkbox"
                              [checked]="isFormatSelected('pdf')"
                              (change)="toggleFormat('pdf')"
                            />
                            PDF
                          </label>
                          <label class="check-item">
                            <input
                              type="checkbox"
                              [checked]="isFormatSelected('json')"
                              (change)="toggleFormat('json')"
                            />
                            JSON
                          </label>
                        </div>
                        <div class="download-footer">
                          <span class="download-note">
                            Los archivos se generan en tu navegador; nada se envía ni se guarda.
                          </span>
                          <button
                            type="button"
                            class="btn-download-primary"
                            [disabled]="selectedFormats().length === 0 || store.isDownloading()"
                            (click)="download(report, msg.assumptions ?? [])"
                          >
                            Descargar ({{ selectedFormats().length }})
                          </button>
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>
        }

        @if (store.isAnalyzing()) {
          <div class="msg assistant">
            <div class="card analyzing">Analizando…</div>
          </div>
        }
      </div>

      <form class="composer" (submit)="onSubmit($event)">
        <div class="composer-box">
          <label for="assistant-input" class="visually-hidden">Instrucción para el asistente</label>
          <textarea
            #composerInput
            id="assistant-input"
            rows="2"
            [placeholder]="inputPlaceholder()"
            [value]="draftText()"
            (input)="onTextareaInput($event)"
            (keydown)="onTextareaKeydown($event)"
          ></textarea>
          <div class="composer-actions">
            <button
              class="icon-btn send"
              type="submit"
              aria-label="Enviar"
              [disabled]="draftText().trim().length === 0 || store.isAnalyzing()"
            >
              ➤
            </button>
          </div>
        </div>
        <p class="composer-hint">
          Enter para enviar · Ctrl/⌘ + Enter o Shift + Enter para salto de línea
        </p>
      </form>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .chat-pane {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
      background: var(--bg);
    }
    .welcome {
      padding: 20px 24px 0;
    }
    .welcome h2 {
      margin: 0 0 6px;
      font-size: 16px;
    }
    .welcome p {
      margin: 0 0 12px;
      color: var(--text-muted);
      font-size: 13px;
    }
    .examples {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .example-chip {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 6px 10px;
      border-radius: 999px;
      font-size: 12px;
      cursor: pointer;
    }
    .example-chip:hover {
      border-color: var(--primary);
      color: var(--primary);
    }
    .chat-messages {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .msg {
      max-width: 84%;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .msg.user {
      align-self: flex-end;
      align-items: flex-end;
    }
    .msg.assistant {
      align-self: flex-start;
      align-items: flex-start;
    }
    .bubble {
      padding: 10px 14px;
      border-radius: 12px;
      line-height: 1.45;
      background: var(--primary);
      color: #ffffff;
      white-space: pre-wrap;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px 14px;
      width: 100%;
    }
    .analyzing {
      color: var(--text-muted);
      font-style: italic;
    }
    .md-body :first-child {
      margin-top: 0;
    }
    .md-body :last-child {
      margin-bottom: 0;
    }
    .typing-cursor {
      display: inline-block;
      margin-top: 2px;
      color: var(--primary);
      font-size: 13px;
      animation: cursor-blink 0.8s steps(2, start) infinite;
    }
    .reveal-in {
      animation: reveal-fade 0.2s ease-out;
    }
    @keyframes cursor-blink {
      to {
        visibility: hidden;
      }
    }
    @keyframes reveal-fade {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .typing-cursor,
      .reveal-in {
        animation: none;
      }
    }
    .quick-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 10px;
    }
    .btn-chip {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid var(--primary);
      background: var(--primary-soft);
      color: var(--primary);
      font-weight: 600;
      cursor: pointer;
      font-size: 13px;
    }
    .btn-option {
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-muted);
      color: var(--text);
      cursor: pointer;
      text-align: left;
      font-size: 13px;
    }
    .report-block {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .report-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
    }
    .report-meta {
      font-size: 12px;
      color: var(--text-muted);
    }
    .chips-bar {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .assumption-chip {
      font-size: 12px;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--chip-bg);
      color: var(--chip-text);
      border: 1px solid #c7d2fe;
      cursor: pointer;
    }
    .assumption-chip.chip-warn {
      background: var(--warn-bg);
      color: var(--warn-text);
      border-color: var(--warn-border);
    }
    .assumption-editor {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px;
      margin-bottom: 10px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 12px;
    }
    .assumption-editor input {
      padding: 3px 6px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th,
    td {
      text-align: left;
      padding: 6px 8px;
      border-bottom: 1px solid var(--border);
    }
    th {
      color: var(--text-muted);
      font-weight: 600;
    }
    .empty-cell {
      text-align: center;
      color: var(--text-muted);
    }
    .btn-download-toggle {
      padding: 5px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-muted);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .download-menu {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
    }
    .download-options {
      display: flex;
      gap: 14px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .check-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      cursor: pointer;
    }
    .download-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .btn-download-primary {
      padding: 6px 12px;
      border: none;
      border-radius: 8px;
      background: var(--primary);
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-download-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .download-note {
      font-size: 11px;
      color: var(--text-muted);
    }
    .composer {
      background: var(--bg);
      padding: 10px 24px 16px;
    }
    .composer-box {
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 8px 10px 8px 14px;
      display: flex;
      align-items: flex-end;
      gap: 8px;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .composer-box:focus-within {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-soft);
      background: var(--surface);
    }
    .composer-box textarea {
      flex: 1;
      min-width: 0;
      width: 100%;
      height: auto;
      field-sizing: content;
      border: none;
      outline: none;
      background: transparent;
      resize: none;
      min-height: 24px;
      min-block-size: 1lh;
      max-height: 92px;
      max-block-size: calc(4lh + 8px);
      overflow-y: auto;
      scrollbar-width: none;
      padding: 4px 0;
      font-family: inherit;
      font-size: 14px;
      line-height: 1.45;
      color: var(--text);
    }
    @supports not (scrollbar-width: none) {
      .composer-box textarea::-webkit-scrollbar {
        display: none;
      }
    }
    .composer-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .icon-btn {
      width: 32px;
      height: 32px;
      border: none;
      border-radius: 8px;
      background: var(--primary);
      color: #ffffff;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
    }
    .icon-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .composer-hint {
      margin: 6px 4px 0;
      font-size: 11px;
      color: var(--text-muted);
    }
  `,
})
export class ChatPanelComponent {
  readonly store = inject(AssistantSessionStore);
  readonly examplePrompts = computed<readonly string[]>(() =>
    this.store
      .allowedActions()
      .map((action) => action.examples[0])
      .filter((example): example is string => example !== undefined && example.length > 0),
  );
  readonly inputPlaceholder = computed<string>(() => {
    const allowed = this.store.allowedActions();
    if (allowed.length === 0) {
      return 'No tienes módulos habilitados. Solicita permisos a tu administrador para usar el asistente.';
    }
    const verbs: string[] = [];
    if (allowed.some((action) => action.kind === 'mutation')) {
      verbs.push('crear');
    }
    if (allowed.some((action) => action.kind === 'query')) {
      verbs.push('consultar');
    }
    const resources = [
      ...new Set(allowed.map((action) => MODULE_PLACEHOLDER_LABELS[action.module])),
    ].join(', ');
    return `Escribe una acción (${verbs.join(', ')}) seguida del módulo o recurso (${resources}). Puedes incluir los datos directamente o esperar a que el asistente te sugiera el orden.`;
  });
  readonly draftText = signal('');
  readonly openDownloadId = signal<string | null>(null);
  readonly selectedFormats = signal<readonly ReportExportFormat[]>(['xlsx', 'pdf']);
  readonly editingReportId = signal<string | null>(null);
  readonly editFrom = signal('');
  readonly editTo = signal('');

  private readonly destroyRef = inject(DestroyRef);
  readonly typingMessageId = signal<string | null>(null);
  readonly typingVisibleChars = signal(0);
  private lastSeenAssistantId: string | null = null;
  private typingTimer: ReturnType<typeof setInterval> | null = null;

  private readonly textareaRef = viewChild<ElementRef<HTMLTextAreaElement>>('composerInput');
  private readonly messagesRef = viewChild<ElementRef<HTMLDivElement>>('messagesContainer');
  private readonly supportsFieldSizing =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('field-sizing', 'content');

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopTyping();
    });

    effect(() => {
      const list = this.store.messages();
      const last = list[list.length - 1];
      if (last === undefined) {
        this.lastSeenAssistantId = null;
        this.stopTyping();
        return;
      }
      if (last.role === 'assistant' && last.id !== this.lastSeenAssistantId) {
        this.lastSeenAssistantId = last.id;
        this.startTyping(last.id, last.markdown);
        return;
      }
      if (last.role === 'user') {
        this.stopTyping();
        queueMicrotask(() => {
          this.scrollMessagesToBottom();
        });
      }
    });
  }

  isMessageTyping(messageId: string): boolean {
    return this.typingMessageId() === messageId;
  }

  displayedMarkdown(msg: ChatMessage): string {
    if (this.typingMessageId() !== msg.id) {
      return msg.markdown;
    }
    return msg.markdown.slice(0, this.typingVisibleChars());
  }

  readValue(event: Event): string {
    const target = event.target;
    return target instanceof HTMLInputElement ? target.value : '';
  }

  onTextareaInput(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement)) {
      return;
    }
    this.draftText.set(target.value);
    this.resizeFallback(target);
  }

  onTextareaKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing) {
      return;
    }
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      void this.submitCurrent();
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement)) {
      return;
    }
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const beforeCursor = target.value.slice(0, start);
    if (target.value.trim().length === 0 || /(?:^|\n)[ \t]*$/.test(beforeCursor)) {
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const next = `${beforeCursor}\n${target.value.slice(end)}`;
      target.value = next;
      target.selectionStart = start + 1;
      target.selectionEnd = start + 1;
      this.draftText.set(next);
      this.resizeFallback(target);
    }
  }

  stringSuggestion(value: QuickValue): string {
    return String(value);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    void this.submitCurrent();
  }

  async runExample(prompt: string): Promise<void> {
    this.draftText.set('');
    await this.store.sendText(prompt);
    this.scrollMessagesToBottom();
  }

  toggleDownloadMenu(messageId: string): void {
    this.openDownloadId.set(this.openDownloadId() === messageId ? null : messageId);
  }

  isFormatSelected(format: ReportExportFormat): boolean {
    return this.selectedFormats().includes(format);
  }

  toggleFormat(format: ReportExportFormat): void {
    const current = this.selectedFormats();
    if (current.includes(format)) {
      this.selectedFormats.set(current.filter((item) => item !== format));
    } else {
      this.selectedFormats.set([...current, format]);
    }
  }

  async download(report: TabularReport, assumptions: readonly Assumption[]): Promise<void> {
    await this.store.downloadReport(report, assumptions, this.selectedFormats());
  }

  openAssumptionEditor(
    messageId: string,
    range: DateRange | undefined,
    assumptions: readonly Assumption[] | undefined,
  ): void {
    if (this.editingReportId() === messageId) {
      this.editingReportId.set(null);
      return;
    }
    const from = range?.from ?? assumptions?.find((a) => a.key === 'from')?.value ?? '';
    const to = range?.to ?? assumptions?.find((a) => a.key === 'to')?.value ?? '';
    this.editFrom.set(from);
    this.editTo.set(to);
    this.editingReportId.set(messageId);
  }

  applyAssumptionEdit(messageId: string): void {
    const from = this.editFrom().trim();
    const to = this.editTo().trim();
    if (from.length === 0 || to.length === 0 || from > to) {
      return;
    }
    const formatDisplay = (iso: string): string => {
      const parts = iso.split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
    };
    const nextAssumptions: Assumption[] = [
      { key: 'from', label: 'Desde', value: from, display: formatDisplay(from), editable: true },
      { key: 'to', label: 'Hasta', value: to, display: formatDisplay(to), editable: true },
    ];
    this.store.recomputeReport(messageId, { from, to }, nextAssumptions);
    this.editingReportId.set(null);
  }

  formatCell(value: string | number | undefined, format?: string): string {
    if (value === undefined) {
      return '';
    }
    if (format === 'currency' && typeof value === 'number') {
      return `$${value.toFixed(2)}`;
    }
    return String(value);
  }

  private async submitCurrent(): Promise<void> {
    const text = this.draftText().trim();
    if (text.length === 0 || this.store.isAnalyzing()) {
      return;
    }
    this.draftText.set('');
    const textarea = this.textareaRef()?.nativeElement;
    if (textarea !== undefined && !this.supportsFieldSizing) {
      textarea.style.height = '';
    }
    await this.store.sendText(text);
    this.scrollMessagesToBottom();
    textarea?.focus();
  }

  private resizeFallback(textarea: HTMLTextAreaElement): void {
    if (this.supportsFieldSizing) {
      return;
    }
    const style = getComputedStyle(textarea);
    const lineHeight = Number.parseFloat(style.lineHeight) || 20;
    const padY =
      (Number.parseFloat(style.paddingTop) || 0) +
      (Number.parseFloat(style.paddingBottom) || 0);
    const maxPx = Math.ceil(lineHeight * 4 + padY);
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxPx)}px`;
  }

  private startTyping(messageId: string, fullText: string): void {
    this.stopTyping();
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || fullText.length === 0) {
      queueMicrotask(() => {
        this.scrollMessagesToBottom();
      });
      return;
    }

    const totalTicks = Math.min(60, Math.max(18, Math.ceil(fullText.length / 4)));
    const step = Math.max(2, Math.ceil(fullText.length / totalTicks));
    this.typingMessageId.set(messageId);
    this.typingVisibleChars.set(Math.min(step, fullText.length));
    queueMicrotask(() => {
      this.scrollMessagesToBottom();
    });

    if (step >= fullText.length) {
      this.stopTyping();
      return;
    }

    this.typingTimer = setInterval(() => {
      const next = Math.min(fullText.length, this.typingVisibleChars() + step);
      this.typingVisibleChars.set(next);
      this.scrollMessagesToBottom();
      if (next >= fullText.length) {
        this.stopTyping();
      }
    }, 18);
  }

  private stopTyping(): void {
    if (this.typingTimer !== null) {
      clearInterval(this.typingTimer);
      this.typingTimer = null;
    }
    this.typingMessageId.set(null);
  }

  private scrollMessagesToBottom(): void {
    const el = this.messagesRef()?.nativeElement;
    if (el !== undefined) {
      el.scrollTop = el.scrollHeight;
    }
  }
}
