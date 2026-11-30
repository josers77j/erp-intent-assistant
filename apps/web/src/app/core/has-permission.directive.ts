import {
  Directive,
  TemplateRef,
  ViewContainerRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { checkActionAccess, type Permission } from '@erp-intent/core';
import { AssistantSessionStore } from './session.store';

@Directive({
  selector: '[appHasPermission]',
  standalone: true,
})
export class HasPermissionDirective {
  readonly appHasPermission = input.required<Permission>();

  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly store = inject(AssistantSessionStore);
  private hasView = false;

  constructor() {
    effect(() => {
      const decision = checkActionAccess(
        this.store.tenant(),
        this.store.user(),
        this.appHasPermission(),
      );
      if (decision.allowed && !this.hasView) {
        this.viewContainer.createEmbeddedView(this.templateRef);
        this.hasView = true;
      } else if (!decision.allowed && this.hasView) {
        this.viewContainer.clear();
        this.hasView = false;
      }
    });
  }
}
