import { Component, inject } from '@angular/core';
import type { ModuleId } from '@erp-intent/core';
import { AssistantSessionStore } from '../core/session.store';

interface ModuleNavItem {
  readonly id: ModuleId;
  readonly label: string;
}

const MODULES: readonly ModuleNavItem[] = [
  { id: 'users', label: 'Usuarios' },
  { id: 'suppliers', label: 'Proveedores' },
  { id: 'purchases', label: 'Órdenes de compra' },
  { id: 'sales', label: 'Órdenes de venta' },
  { id: 'reports', label: 'Reportes' },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  template: `
    <aside class="sidebar">
      <div>
        <p class="nav-title">Módulos ERP</p>
        <ul class="nav-list">
          @for (item of modules; track item.id) {
            <li>
              <button
                type="button"
                class="nav-item"
                [class.active]="store.activeModule() === item.id"
                (click)="store.setActiveModule(item.id)"
              >
                <span>{{ item.label }}</span>
                <span class="count">{{ countFor(item.id) }}</span>
              </button>
            </li>
          }
        </ul>

        <p class="nav-title nav-title-spaced">Administración SaaS</p>
        <ul class="nav-list">
          <li>
            <button
              type="button"
              class="nav-item"
              [class.active]="store.activeModule() === 'monitoring'"
              (click)="store.setActiveModule('monitoring')"
            >
              <span>Monitor de uso IA</span>
              <span class="count">{{ store.usageSummary().requests }}</span>
            </button>
          </li>
        </ul>

        @if (store.activeModule() !== 'monitoring') {
          <div class="rbac-test-box">
            <button
              type="button"
              class="btn-secondary"
              (click)="store.testDirectServiceCall(store.activeModule())"
            >
              Probar servicio directo (RBAC)
            </button>
            @if (store.lastDirectTestResult(); as result) {
              <p class="rbac-result">{{ result }}</p>
            }
          </div>
        }
      </div>

      <div class="privacy-box">
        <strong>Sesión volátil:</strong> nada se guarda en almacenamiento ni en logs.
        <button type="button" class="btn-secondary" (click)="store.clearSession()">
          Borrar sesión
        </button>
        <button type="button" class="btn-secondary" (click)="store.resetAllDemoData()">
          Reiniciar demo
        </button>
      </div>
    </aside>
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }
    .sidebar {
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 16px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 16px;
      height: 100%;
      overflow-y: auto;
    }
    .nav-title {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
      margin: 0 8px 8px;
    }
    .nav-title-spaced {
      margin-top: 14px;
    }
    .nav-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .nav-item {
      width: 100%;
      border: none;
      background: transparent;
      padding: 8px 10px;
      border-radius: 8px;
      color: var(--text-muted);
      font-weight: 500;
      font-size: 13px;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      text-align: left;
    }
    .nav-item:hover {
      background: var(--surface-muted);
      color: var(--text);
    }
    .nav-item.active {
      background: var(--primary-soft);
      color: var(--primary);
      font-weight: 600;
    }
    .count {
      font-size: 12px;
    }
    .rbac-test-box {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }
    .rbac-result {
      margin: 8px 0 0;
      font-size: 11px;
      line-height: 1.4;
      color: var(--text-muted);
    }
    .privacy-box {
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 10px;
      font-size: 12px;
      color: var(--text-muted);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .btn-secondary {
      width: 100%;
      padding: 6px 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
      color: var(--text);
    }
    .btn-secondary:hover {
      background: var(--surface-muted);
    }
  `,
})
export class SidebarComponent {
  readonly store = inject(AssistantSessionStore);
  readonly modules = MODULES;

  countFor(moduleId: ModuleId): string {
    switch (moduleId) {
      case 'users':
        return String(this.store.usersList().length);
      case 'suppliers':
        return String(this.store.suppliersList().length);
      case 'purchases':
        return String(this.store.purchasesList().length);
      case 'sales':
        return String(this.store.salesList().length);
      case 'reports':
        return '—';
    }
  }
}
