import { TestBed } from '@angular/core/testing';
import { MarkdownPipe } from './markdown.pipe';

describe('MarkdownPipe', () => {
  let pipe: MarkdownPipe;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MarkdownPipe] });
    pipe = TestBed.inject(MarkdownPipe);
  });

  it('renders bold and bulleted lists safely', () => {
    const html = pipe.transform('**Proveedor X**\n- NIT: 932932\n- Estado: Activo');
    expect(html).toContain('<strong>Proveedor X</strong>');
    expect(html).toContain('<li>NIT: 932932</li>');
  });

  it('strips dangerous script tags and event handlers', () => {
    const html = pipe.transform('Hola <script>alert(1)</script><img src="x" onerror="alert(2)">');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
  });
});
