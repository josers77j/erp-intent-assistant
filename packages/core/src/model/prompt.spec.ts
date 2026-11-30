import { describe, expect, it } from 'vitest';
import type { ActionCatalogEntry } from '../schema/types.js';
import {
  buildExtractionSystemPrompt,
  normalizeWireExtraction,
  parseModelExtraction,
} from './index.js';

const SAMPLE_CATALOG: readonly ActionCatalogEntry[] = [
  {
    id: 'suppliers.create',
    kind: 'mutation',
    description: 'Crear proveedor',
    examples: ['crear proveedor X'],
    sections: ['general', 'fiscal'],
    fields: [{ key: 'name', type: 'string', label: 'Nombre', required: true }],
  },
];

describe('model prompt and wire normalization', () => {
  it('builds a system prompt containing instructions, catalog, and optional activeDraft', () => {
    const basePrompt = buildExtractionSystemPrompt({
      utterance: 'crear proveedor X',
      catalog: SAMPLE_CATALOG,
      locale: 'es',
    });
    expect(basePrompt).toContain('suppliers.create');
    expect(basePrompt).not.toContain('ActiveDraft:');

    const editPrompt = buildExtractionSystemPrompt({
      utterance: 'cambia el correo',
      catalog: SAMPLE_CATALOG,
      activeDraft: { actionId: 'suppliers.create', sections: ['general', 'fiscal'] },
      locale: 'es',
    });
    expect(editPrompt).toContain('ActiveDraft:');
    expect(editPrompt).toContain('edit_draft');
    expect(editPrompt).toContain('synonyms');
    expect(editPrompt).toContain('minor spelling or typing mistakes');
  });

  it('normalizes array-encoded fields and strips null optional properties before parseModelExtraction', () => {
    const wire = {
      intent: 'start_action',
      actionId: 'suppliers.create',
      candidateActionIds: null,
      fields: [
        { key: 'name', value: 'X' },
        { key: 'nit', value: '932932' },
        { key: '  ', value: 'ignored' },
      ],
      mentions: [{ field: 'lines', text: 'termos', quantity: null }],
      timeExpression: null,
      targetSection: null,
    };

    const parsed = parseModelExtraction(normalizeWireExtraction(wire));
    expect(parsed).toEqual({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X', nit: '932932' },
      mentions: [{ field: 'lines', text: 'termos' }],
    });
  });

  it('passes through plain object fields and non-object inputs cleanly', () => {
    const plain = {
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X' },
      mentions: [],
    };
    expect(parseModelExtraction(normalizeWireExtraction(plain))).toEqual(plain);
    expect(normalizeWireExtraction('raw-string')).toBe('raw-string');
    expect(normalizeWireExtraction(null)).toBeNull();
  });
});
