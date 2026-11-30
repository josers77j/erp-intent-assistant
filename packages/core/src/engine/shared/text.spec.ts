import { describe, expect, it } from 'vitest';
import { levenshtein, normalizeText, singularizeToken, tokenize } from './text.js';

describe('text utilities', () => {
  it('normalizes accents, case, and punctuation', () => {
    expect(normalizeText('  ¡Actividad Económica, NIT-932932!  ')).toBe(
      'actividad economica nit 932932',
    );
    expect(normalizeText('Año pasado / Café')).toBe('ano pasado cafe');
  });

  it('singularizes Spanish plural tokens conservatively', () => {
    expect(singularizeToken('termos')).toBe('termo');
    expect(singularizeToken('filtros')).toBe('filtro');
    expect(singularizeToken('proveedores')).toBe('proveedor');
    expect(singularizeToken('mes')).toBe('mes');
    expect(tokenize('2 Termos y Proveedores')).toEqual(['2', 'termo', 'y', 'proveedor']);
  });

  it('computes levenshtein edit distance', () => {
    expect(levenshtein('termo', 'termo')).toBe(0);
    expect(levenshtein('termp', 'termo')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('abc', '')).toBe(3);
  });
});
