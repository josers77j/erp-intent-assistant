import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { AssistantSessionStore } from './core/session.store';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('renders the Spanish interactive workspace when access is allowed', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Asistente ERP');
    expect(compiled.querySelector('app-chat-panel')).not.toBeNull();
  });

  it('hides the chat panel via *appHasPermission and shows locked notice when tenant is LOCKED', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(AssistantSessionStore);
    store.setTenantPlan('LOCKED');
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-chat-panel')).toBeNull();
    expect(compiled.textContent).toContain('Asistente no disponible');
  });
});
