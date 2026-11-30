import { describe, expect, it } from 'vitest';
import { TEST_ENTITY_RECORDS } from '../../__fixtures__/actions.js';
import { findMatchingKinds, resolveEntity, resolveLineItems } from './index.js';

describe('entity disambiguation', () => {
  it('returns ambiguous candidates sorted by Spanish label when multiple products match', () => {
    const result = resolveEntity('filtro', 'product', TEST_ENTITY_RECORDS);

    expect(result.status).toBe('ambiguous');
    if (result.status === 'ambiguous') {
      expect(result.candidates.map((c) => c.record.code)).toEqual(['FIL-001', 'FIL-002']);
      expect(result.candidates.map((c) => c.record.label)).toEqual([
        'Filtro de agua 5L',
        'Filtro de café reutilizable',
      ]);
    }
  });

  it('resolves singularized prefixes, exact codes, and multi-word prefix matches', () => {
    const termo = resolveEntity('termos', 'product', TEST_ENTITY_RECORDS);
    expect(termo).toMatchObject({ status: 'resolved', record: { code: 'TER-001' } });

    const byCode = resolveEntity('fil-001', 'product', TEST_ENTITY_RECORDS);
    expect(byCode).toMatchObject({ status: 'resolved', score: 1.0, record: { code: 'FIL-001' } });

    const byPhrase = resolveEntity('filtro de agua', 'product', TEST_ENTITY_RECORDS);
    expect(byPhrase).toMatchObject({ status: 'resolved', record: { code: 'FIL-001' } });
  });

  it('never auto-resolves fuzzy-only matches and returns not_found when nothing matches', () => {
    const typo = resolveEntity('termp', 'product', TEST_ENTITY_RECORDS);
    expect(typo.status).toBe('ambiguous');
    if (typo.status === 'ambiguous') {
      expect(typo.candidates).toHaveLength(1);
      expect(typo.candidates[0]?.record.code).toBe('TER-001');
      expect(typo.candidates[0]?.score).toBe(0.6);
    }

    expect(resolveEntity('xyz', 'product', TEST_ENTITY_RECORDS)).toEqual({ status: 'not_found' });
  });

  it('detects matching kinds across customer and supplier for ambiguous person names', () => {
    const kinds = findMatchingKinds('Ana', ['customer', 'supplier'], TEST_ENTITY_RECORDS);
    expect(kinds).toEqual(['customer', 'supplier']);
  });

  it('resolves line items while preserving quantities', () => {
    const lines = resolveLineItems(
      [
        { text: 'termos', quantity: 2 },
        { text: 'filtro', quantity: 1 },
      ],
      'product',
      TEST_ENTITY_RECORDS,
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      text: 'termos',
      quantity: 2,
      resolution: { status: 'resolved', record: { code: 'TER-001' } },
    });
    expect(lines[1]?.quantity).toBe(1);
    expect(lines[1]?.resolution.status).toBe('ambiguous');
  });
});
