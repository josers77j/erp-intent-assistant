const PLURAL_ES_CONSONANTS = new Set(['r', 'l', 'n', 'd', 'z']);

export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function singularizeToken(t: string): string {
  if (t.length > 4 && t.endsWith('es')) {
    const preceding = t.charAt(t.length - 3);
    if (PLURAL_ES_CONSONANTS.has(preceding)) {
      return t.slice(0, -2);
    }
  }
  if (t.length > 3 && t.endsWith('s')) {
    return t.slice(0, -1);
  }
  return t;
}

export function tokenize(s: string): string[] {
  const normalized = normalizeText(s);
  if (normalized.length === 0) {
    return [];
  }
  return normalized.split(' ').map(singularizeToken);
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) {
    return n;
  }
  if (n === 0) {
    return m;
  }

  let prev: number[] = Array.from({ length: n + 1 }, (_, index) => index);
  let curr: number[] = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const charA = a.charAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = charA === b.charAt(j - 1) ? 0 : 1;
      const deletion = (prev[j] ?? 0) + 1;
      const insertion = (curr[j - 1] ?? 0) + 1;
      const substitution = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(deletion, insertion, substitution);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[n] ?? 0;
}
