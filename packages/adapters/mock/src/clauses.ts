import { levenshtein, type ActionCatalogEntry } from '@erp-intent/core';
import type { MockActionRule } from './rules.js';

export interface FoldedText {
  readonly original: string;
  readonly folded: string;
  readonly source: string;
}

export interface ExtractedClauses {
  readonly fields: Record<string, unknown>;
  readonly mentions: { readonly field: string; readonly text: string; readonly quantity?: number }[];
}

interface MarkerOccurrence {
  readonly phrase: string;
  readonly start: number;
  readonly end: number;
  readonly kind: 'field' | 'name' | 'entity' | 'lines';
  readonly key: string;
}

export function foldPhrase(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function foldText(utterance: string): FoldedText {
  const original = utterance.normalize('NFC');
  const folded = utterance
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
  const source = original.length === folded.length ? original : folded;
  return { original, folded, source };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function hasWordOrPhrase(foldedText: string, phrase: string): boolean {
  const foldedPhrase = foldPhrase(phrase);
  if (foldedPhrase.length === 0) {
    return false;
  }
  const regex = new RegExp(`(?<![a-z0-9])${escapeRegex(foldedPhrase)}(?![a-z0-9])`);
  return regex.test(foldedText);
}

export function hasFuzzyWordOrPhrase(foldedText: string, phrase: string): boolean {
  if (hasWordOrPhrase(foldedText, phrase)) {
    return true;
  }
  const foldedPhrase = foldPhrase(phrase);
  if (foldedPhrase.length < 5 || foldedPhrase.includes(' ')) {
    return false;
  }
  const maxDistance = foldedPhrase.length >= 8 ? 2 : 1;
  const tokens = foldedText.match(/[a-z0-9]+/g) ?? [];
  return tokens.some(
    (token) =>
      token.length >= 5 &&
      Math.abs(token.length - foldedPhrase.length) <= maxDistance &&
      levenshtein(token, foldedPhrase) <= maxDistance,
  );
}

const DATE_PERIOD_CUE_RE =
  /\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|hoy|ayer|manana|semana|mes|meses|ano|anos|trimestre|bimestre|semestre|ultimo|ultima|ultimos|ultimas|pasado|pasada|actual|este|esta)\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b20\d{2}\b|\bdel?\s+\d{1,2}\b/;

export function hasDateOrPeriodCue(foldedText: string): boolean {
  return DATE_PERIOD_CUE_RE.test(foldedText);
}

function collectOccurrences(
  folded: string,
  phrase: string,
  kind: MarkerOccurrence['kind'],
  key: string,
  out: MarkerOccurrence[],
): void {
  const foldedPhrase = foldPhrase(phrase);
  if (foldedPhrase.length === 0) {
    return;
  }
  const regex = new RegExp(`(?<![a-z0-9])${escapeRegex(foldedPhrase)}(?![a-z0-9])`, 'g');
  let match = regex.exec(folded);
  while (match !== null) {
    out.push({
      phrase: foldedPhrase,
      start: match.index,
      end: match.index + match[0].length,
      kind,
      key,
    });
    match = regex.exec(folded);
  }
}

function cleanClauseValue(raw: string, cutAtComma: boolean): string {
  let value = raw;
  if (cutAtComma) {
    const separatorIndex = value.search(/[,;]/);
    if (separatorIndex !== -1) {
      value = value.slice(0, separatorIndex);
    }
  }
  return value
    .trim()
    .replace(/^(?:[:=]|(?:a|por|es)\b)\s*/i, '')
    .replace(/[.,;]+$/, '')
    .trim();
}

function parseLineMentions(
  field: string,
  cleaned: string,
): { readonly field: string; readonly text: string; readonly quantity?: number }[] {
  const parts = cleaned
    .split(/\s*(?:,|\by\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  return parts.map((part) => {
    const match = /^(\d+)\s+(.+)$/.exec(part);
    if (match !== null && match[1] !== undefined && match[2] !== undefined) {
      return {
        field,
        text: match[2].trim(),
        quantity: Number(match[1]),
      };
    }
    return { field, text: part };
  });
}

export function extractClauses(
  source: string,
  folded: string,
  entry: ActionCatalogEntry,
  rule?: MockActionRule,
): ExtractedClauses {
  const rawOccurrences: MarkerOccurrence[] = [];

  for (const field of entry.fields) {
    if (
      field.type === 'string' ||
      field.type === 'email' ||
      field.type === 'number' ||
      field.type === 'enum'
    ) {
      collectOccurrences(folded, field.label, 'field', field.key, rawOccurrences);
    }
  }

  if (rule?.nameField !== undefined) {
    for (const phrase of rule.nameField.after) {
      collectOccurrences(folded, phrase, 'name', rule.nameField.key, rawOccurrences);
    }
  }
  if (rule?.entityField !== undefined) {
    for (const phrase of rule.entityField.after) {
      collectOccurrences(folded, phrase, 'entity', rule.entityField.key, rawOccurrences);
    }
  }
  if (rule?.linesField !== undefined) {
    for (const phrase of rule.linesField.after) {
      collectOccurrences(folded, phrase, 'lines', rule.linesField.key, rawOccurrences);
    }
  }

  rawOccurrences.sort((a, b) => {
    if (a.start !== b.start) {
      return a.start - b.start;
    }
    return b.end - b.start - (a.end - a.start);
  });

  const kept: MarkerOccurrence[] = [];
  let cursor = 0;
  for (const occ of rawOccurrences) {
    if (occ.start >= cursor) {
      kept.push(occ);
      cursor = occ.end;
    }
  }

  const fields: Record<string, unknown> = {};
  const mentions: { readonly field: string; readonly text: string; readonly quantity?: number }[] =
    [];

  for (let i = 0; i < kept.length; i += 1) {
    const current = kept[i];
    if (current === undefined) {
      continue;
    }
    const next = kept[i + 1];
    const nextStart = next !== undefined ? next.start : source.length;
    const rawSlice = source.slice(current.end, nextStart);
    const cleaned = cleanClauseValue(rawSlice, current.kind !== 'lines');
    if (cleaned.length === 0) {
      continue;
    }

    if (current.kind === 'field' || current.kind === 'name') {
      if (fields[current.key] === undefined) {
        fields[current.key] = cleaned;
      }
      continue;
    }

    if (current.kind === 'entity') {
      mentions.push({ field: current.key, text: cleaned });
      continue;
    }

    mentions.push(...parseLineMentions(current.key, cleaned));
  }

  return { fields, mentions };
}
