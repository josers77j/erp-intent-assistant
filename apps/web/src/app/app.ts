import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PACKAGE_NAME } from '@erp-intent/core';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('Asistente de comandos ERP — en construcción');
  protected readonly corePackage = signal(PACKAGE_NAME);
}
