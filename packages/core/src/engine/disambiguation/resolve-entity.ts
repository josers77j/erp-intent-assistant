import type { EntityKind } from '../../schema/types.js';
import { levenshtein, tokenize } from '../shared/text.js';

export interface EntityRecord {
  readonly id: string;
  readonly kind: EntityKind;
  readonly label: string;
  readonly code?: string;
  readonly aliases?: readonly string[];
  readonly detail?: string;
}

export interface EntityCandidate {
  readonly record: EntityRecord;
  readonly score: number;
}

export type EntityResolution =
  | { readonly status: 'resolved'; readonly record: EntityRecord; readonly score: number }
  | { readonly status: 'ambiguous'; readonly candidates: readonly EntityCandidate[] }
  | { readonly status: 'not_found' };

export interface LineMention {
  readonly text: string;
  readonly quantity: number;
}

export interface LineResolution {
  readonly text: string;
  readonly quantity: number;
  readonly resolution: EntityResolution;
}

const DEFAULT_MAX_CANDIDATES = 5;

function scoreRecord(mentionTokens: readonly string[], record: EntityRecord): number {
  const mentionJoined = mentionTokens.join(' ');
  const labelTokens = tokenize(record.label);
  const aliasTokensList = (record.aliases ?? []).map(tokenize);
  const exactPhrases: readonly (readonly string[])[] = [
    labelTokens,
    ...(record.code !== undefined ? [tokenize(record.code)] : []),
    ...aliasTokensList,
  ];

  if (exactPhrases.some((tokens) => tokens.length > 0 && tokens.join(' ') === mentionJoined)) {
    return 1.0;
  }

  const prefixPhrases: readonly (readonly string[])[] = [labelTokens, ...aliasTokensList];
  const isPrefixMatch = prefixPhrases.some(
    (phraseTokens) =>
      phraseTokens.length > 0 &&
      mentionTokens.every((mt) =>
        phraseTokens.some((pt) => pt === mt || (mt.length >= 3 && pt.startsWith(mt))),
      ),
  );
  if (isPrefixMatch) {
    return 0.8;
  }

  if (mentionTokens.length === 1) {
    const single = mentionTokens[0];
    if (single !== undefined && single.length >= 5) {
      const hasFuzzy = labelTokens.some((lt) => levenshtein(single, lt) <= 1);
      if (hasFuzzy) {
        return 0.6;
      }
    }
  }

  return 0;
}

export function resolveEntity(
  mention: string,
  kind: EntityKind,
  records: readonly EntityRecord[],
  options?: { readonly maxCandidates?: number },
): EntityResolution {
  const maxCandidates = options?.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  const mentionTokens = tokenize(mention);
  if (mentionTokens.length === 0) {
    return { status: 'not_found' };
  }

  const candidates: EntityCandidate[] = [];
  for (const record of records) {
    if (record.kind !== kind) {
      continue;
    }
    const score = scoreRecord(mentionTokens, record);
    if (score > 0) {
      candidates.push({ record, score });
    }
  }

  if (candidates.length === 0) {
    return { status: 'not_found' };
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const byLabel = a.record.label.localeCompare(b.record.label, 'es');
    if (byLabel !== 0) {
      return byLabel;
    }
    return a.record.id.localeCompare(b.record.id);
  });

  const exactMatches = candidates.filter((candidate) => candidate.score === 1.0);
  if (exactMatches.length === 1 && exactMatches[0] !== undefined) {
    return { status: 'resolved', record: exactMatches[0].record, score: 1.0 };
  }
  if (exactMatches.length > 1) {
    return { status: 'ambiguous', candidates: exactMatches.slice(0, maxCandidates) };
  }

  const top = candidates[0];
  if (top !== undefined && top.score >= 0.8) {
    const tiedAtTop = candidates.filter((candidate) => candidate.score === top.score);
    if (tiedAtTop.length === 1) {
      return { status: 'resolved', record: top.record, score: top.score };
    }
  }

  return { status: 'ambiguous', candidates: candidates.slice(0, maxCandidates) };
}

export function findMatchingKinds(
  mention: string,
  kinds: readonly EntityKind[],
  records: readonly EntityRecord[],
): readonly EntityKind[] {
  return kinds.filter((kind) => resolveEntity(mention, kind, records).status !== 'not_found');
}

export function resolveLineItems(
  lines: readonly LineMention[],
  kind: EntityKind,
  records: readonly EntityRecord[],
): readonly LineResolution[] {
  return lines.map((line) => ({
    text: line.text,
    quantity: line.quantity,
    resolution: resolveEntity(line.text, kind, records),
  }));
}
