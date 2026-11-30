import { Component, inject } from '@angular/core';
import { ChatPanelComponent } from './assistant/chat-panel.component';
import { HasPermissionDirective } from './core/has-permission.directive';
import { AssistantSessionStore } from './core/session.store';
import { DraftPanelComponent } from './draft-form/draft-panel.component';
import { SidebarComponent } from './layout/sidebar.component';
import { TopbarComponent } from './layout/topbar.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    TopbarComponent,
    SidebarComponent,
    ChatPanelComponent,
    DraftPanelComponent,
    HasPermissionDirective,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly store = inject(AssistantSessionStore);
}
