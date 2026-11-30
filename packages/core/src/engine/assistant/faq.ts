import { checkActionAccess } from '../../access/access-policy.js';
import type { TenantContext, UserContext } from '../../access/permissions.js';
import type { ActionCatalogEntry, QuickOption } from '../../schema/types.js';
import { normalizeText } from '../shared/text.js';
import { matchesKeywordFuzzy } from './fallback-classifier.js';
import type { AssistantTurn, EngineResult, FaqEntry, SessionState } from './types.js';

export const FAQ_ACTION_PREFIX = 'faq.';

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const DATA_MARKER_RE = /(?:\b(?:nit|nrc)\s+\d|\bcon\s+\d+\s+[a-z])/i;

const FAQ_MENU_RE =
  /^(?:(?:hola|buenos dias|buenas tardes|buenas noches)\s+)?(?:tengo una duda|tengo dudas|tengo una consulta|tengo consultas|quiero hacer una pregunta|preguntas frecuentes|ver preguntas frecuentes|faqs?|centro de ayuda|necesito ayuda)$/;

const FAQ_NUMBER_RE = /^(?:(?:opcion|numero|num)\s+)?(\d{1,2})$/;

const DOUBT_OR_QUESTION_RE =
  /(?:^|\s)(?:tengo una duda|tengo dudas|tengo una consulta|duda sobre|consulta sobre|preguntas frecuentes|faqs?|soporte|explicame|me explicas)\b|^(?:como|que|cual|cuales|por que|donde|cuando|quien|se puede)\b/;

function formatFaqResponse(faq: FaqEntry): AssistantTurn {
  return {
    status: 'info',
    message: `### ${faq.question}\n\n${faq.answer}`,
    suggestions: [{ value: 'preguntas frecuentes', label: 'Ver preguntas frecuentes' }],
  };
}

export function filterAllowedFaqs(
  faqs: readonly FaqEntry[],
  tenant: TenantContext,
  user: UserContext,
): readonly FaqEntry[] {
  return faqs.filter(
    (faq) =>
      faq.requiredPermission === undefined ||
      checkActionAccess(tenant, user, faq.requiredPermission).allowed,
  );
}

export function looksLikeDoubtOrQuestion(utterance: string): boolean {
  if (utterance.includes('?')) {
    return true;
  }
  return DOUBT_OR_QUESTION_RE.test(normalizeText(utterance));
}

function matchesFaqKeyword(normalized: string, keyword: string): boolean {
  if (matchesKeywordFuzzy(normalized, keyword)) {
    return true;
  }
  const parts = keyword.split(' ').filter((part) => part.length > 0);
  if (parts.length < 2) {
    return false;
  }
  return parts.every((part) => matchesKeywordFuzzy(normalized, part));
}

export function handleDeterministicFaq(
  utterance: string,
  session: SessionState,
  allowedFaqs: readonly FaqEntry[],
): EngineResult | null {
  if (allowedFaqs.length === 0 || EMAIL_RE.test(utterance) || DATA_MARKER_RE.test(utterance)) {
    return null;
  }

  const norm = normalizeText(utterance);
  if (norm.length === 0) {
    return null;
  }

  if (session.faqMenuIds !== undefined && session.faqMenuIds.length > 0) {
    const numMatch = FAQ_NUMBER_RE.exec(norm);
    if (numMatch !== null && numMatch[1] !== undefined) {
      const index = Number(numMatch[1]);
      if (index >= 1 && index <= session.faqMenuIds.length) {
        const targetId = session.faqMenuIds[index - 1];
        const matchedFaq = allowedFaqs.find((faq) => faq.id === targetId);
        if (matchedFaq !== undefined) {
          return { turn: formatFaqResponse(matchedFaq), session };
        }
      }
      return {
        turn: {
          status: 'info',
          message: `Por favor indica un número entre **1** y **${session.faqMenuIds.length}**, reformula tu consulta o contacta al **equipo de soporte técnico**.`,
          suggestions: [{ value: 'preguntas frecuentes', label: 'Ver preguntas frecuentes' }],
        },
        session,
      };
    }
  }

  if (FAQ_MENU_RE.test(norm)) {
    const numberedList = allowedFaqs.map((faq, idx) => `${idx + 1}. ${faq.question}`).join('\n');
    const suggestions: QuickOption[] = allowedFaqs.map((faq, idx) => ({
      value: String(idx + 1),
      label: `${idx + 1}. ${faq.question}`,
    }));
    return {
      turn: {
        status: 'info',
        message: `¿Sobre qué tienes dudas? Aquí tienes las preguntas frecuentes disponibles:\n\n${numberedList}\n\nPuedes **escribir tu duda concreta**, responder con el **número** (por ejemplo \`1\`) o hacer clic en una opción:`,
        suggestions,
      },
      session: {
        ...session,
        faqMenuIds: allowedFaqs.map((faq) => faq.id),
      },
    };
  }

  let bestFaq: FaqEntry | null = null;
  let bestScore = 0;

  for (const faq of allowedFaqs) {
    if (normalizeText(faq.question) === norm) {
      return { turn: formatFaqResponse(faq), session };
    }
    let score = 0;
    for (const rawKw of faq.keywords) {
      const kw = normalizeText(rawKw);
      if (kw.length > 0 && matchesFaqKeyword(norm, kw)) {
        score += kw.includes(' ') ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestFaq = faq;
    }
  }

  if (bestFaq !== null && bestScore >= 2) {
    return { turn: formatFaqResponse(bestFaq), session };
  }

  return null;
}

export function faqsToCatalogEntries(allowedFaqs: readonly FaqEntry[]): readonly ActionCatalogEntry[] {
  return allowedFaqs.map((faq) => ({
    id: `${FAQ_ACTION_PREFIX}${faq.id}`,
    kind: 'query',
    description: faq.question,
    examples: [faq.question],
    sections: [],
    fields: [],
  }));
}

export function resolveFaqByCatalogId(
  actionId: string,
  allowedFaqs: readonly FaqEntry[],
): AssistantTurn | null {
  if (!actionId.startsWith(FAQ_ACTION_PREFIX)) {
    return null;
  }
  const faqId = actionId.slice(FAQ_ACTION_PREFIX.length);
  const found = allowedFaqs.find((faq) => faq.id === faqId);
  return found !== undefined ? formatFaqResponse(found) : null;
}

export function buildUnresolvedDoubtTurn(
  utterance: string,
  allowedFaqs: readonly FaqEntry[],
): AssistantTurn {
  const norm = normalizeText(utterance);
  const tokens = norm.split(' ').filter((token) => token.length >= 4);

  const ranked = allowedFaqs
    .map((faq) => {
      const targetText = `${normalizeText(faq.question)} ${faq.keywords.map(normalizeText).join(' ')}`;
      let overlap = 0;
      for (const token of tokens) {
        if (matchesKeywordFuzzy(targetText, token)) {
          overlap += 1;
        }
      }
      return { faq, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap);

  const topRelated = ranked.slice(0, 3).map((item) => item.faq);
  const suggestions: QuickOption[] = [
    ...topRelated.map((faq) => ({
      value: faq.question,
      label: faq.question,
    })),
    { value: 'preguntas frecuentes', label: 'Ver todas las preguntas frecuentes' },
  ];

  return {
    status: 'info',
    message:
      'No logré entender con exactitud tu duda. Puedes intentar **reformular tu pregunta**, revisar alguna pregunta relacionada abajo, o contactar al **equipo de soporte técnico** para mayor información.',
    suggestions,
  };
}
