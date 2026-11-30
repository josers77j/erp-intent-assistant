import { Pipe, SecurityContext, inject, type PipeTransform } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { marked } from 'marked';

@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  private readonly sanitizer = inject(DomSanitizer);

  transform(value: string): string {
    if (value.trim().length === 0) {
      return '';
    }
    const rendered = marked.parse(value, { async: false, breaks: true });
    const rawHtml = typeof rendered === 'string' ? rendered : '';
    return this.sanitizer.sanitize(SecurityContext.HTML, rawHtml) ?? '';
  }
}
