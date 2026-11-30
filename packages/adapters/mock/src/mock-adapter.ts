import {
  estimateTokens,
  type ActionCatalogEntry,
  type ExtractionRequest,
  type ExtractionResponse,
  type ModelAdapter,
  type ModelExtraction,
} from '@erp-intent/core';
import {
  extractClauses,
  foldPhrase,
  foldText,
  hasDateOrPeriodCue,
  hasFuzzyWordOrPhrase,
  hasWordOrPhrase,
} from './clauses.js';
import type { MockActionRule, MockAdapterOptions, MockAmbiguityRule } from './rules.js';

const EDIT_VERB_RE =
  /\b(?:cambia|cambiar|modifica|modificar|actualiza|actualizar|corrige|corregir|pon|ponle)\b/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export class MockModelAdapter implements ModelAdapter {
  readonly id = 'mock' as const;
  private readonly rules: readonly MockActionRule[];
  private readonly ambiguityRules: readonly MockAmbiguityRule[];

  constructor(options: MockAdapterOptions) {
    this.rules = options.rules;
    this.ambiguityRules = options.ambiguityRules ?? [];
  }

  async extract(request: ExtractionRequest): Promise<ExtractionResponse> {
    const extraction = this.extractSync(request);
    return {
      extraction,
      usage: {
        inputTokens: estimateTokens(request),
        outputTokens: estimateTokens(extraction),
        estimated: true,
      },
    };
  }

  private extractSync(request: ExtractionRequest): ModelExtraction {
    const { source, folded } = foldText(request.utterance);
    const catalogById = new Map<string, ActionCatalogEntry>(
      request.catalog.map((entry) => [entry.id, entry]),
    );
    const rulesByActionId = new Map<string, MockActionRule>(
      this.rules.map((rule) => [rule.actionId, rule]),
    );

    const bestRuleMatch = this.findBestRule(folded);
    const bestRule =
      bestRuleMatch !== undefined && catalogById.has(bestRuleMatch.actionId)
        ? bestRuleMatch
        : undefined;

    if (request.activeDraft !== undefined && bestRuleMatch === undefined) {
      const activeEntry = catalogById.get(request.activeDraft.actionId);
      if (activeEntry !== undefined) {
        const activeRule = rulesByActionId.get(activeEntry.id);
        const extracted = this.buildForEntry(
          request.utterance,
          source,
          folded,
          activeEntry,
          activeRule,
        );
        const hasExtractedData =
          Object.keys(extracted.fields).length > 0 ||
          extracted.mentions.length > 0 ||
          extracted.timeExpression !== undefined;
        if (EDIT_VERB_RE.test(folded) || hasExtractedData) {
          const targetSection = activeEntry.sections.find((sectionId) =>
            hasWordOrPhrase(folded, sectionId),
          );
          return {
            intent: 'edit_draft',
            actionId: activeEntry.id,
            fields: extracted.fields,
            mentions: extracted.mentions,
            ...(extracted.timeExpression !== undefined
              ? { timeExpression: extracted.timeExpression }
              : {}),
            ...(targetSection !== undefined ? { targetSection } : {}),
          };
        }
      }
    }

    if (bestRule !== undefined) {
      const entry = catalogById.get(bestRule.actionId);
      if (entry !== undefined) {
        const extracted = this.buildForEntry(
          request.utterance,
          source,
          folded,
          entry,
          bestRule,
        );
        return {
          intent: 'start_action',
          actionId: entry.id,
          fields: extracted.fields,
          mentions: extracted.mentions,
          ...(extracted.timeExpression !== undefined
            ? { timeExpression: extracted.timeExpression }
            : {}),
        };
      }
    }

    if (bestRuleMatch !== undefined) {
      return {
        intent: 'unknown',
        fields: {},
        mentions: [],
      };
    }

    for (const ambRule of this.ambiguityRules) {
      const exactMatch = ambRule.triggers.some((trigger) => hasWordOrPhrase(folded, trigger));
      const flexMatch =
        ambRule.resourceKeywords !== undefined &&
        ambRule.resourceKeywords.some((kw) => hasFuzzyWordOrPhrase(folded, kw)) &&
        (ambRule.actionVerbs === undefined ||
          ambRule.actionVerbs.some((verb) => hasFuzzyWordOrPhrase(folded, verb)));
      if (!exactMatch && !flexMatch) {
        continue;
      }
      const allowedCandidates = ambRule.candidateActionIds.filter((id) => catalogById.has(id));
      if (allowedCandidates.length >= 2) {
        return {
          intent: 'start_action',
          candidateActionIds: allowedCandidates,
          fields: {},
          mentions: [],
        };
      }
      if (allowedCandidates.length === 1 && allowedCandidates[0] !== undefined) {
        const singleEntry = catalogById.get(allowedCandidates[0]);
        if (singleEntry !== undefined) {
          const singleRule = rulesByActionId.get(singleEntry.id);
          const extracted = this.buildForEntry(
            request.utterance,
            source,
            folded,
            singleEntry,
            singleRule,
          );
          return {
            intent: 'start_action',
            actionId: singleEntry.id,
            fields: extracted.fields,
            mentions: extracted.mentions,
            ...(extracted.timeExpression !== undefined
              ? { timeExpression: extracted.timeExpression }
              : {}),
          };
        }
      }
    }

    return {
      intent: 'unknown',
      fields: {},
      mentions: [],
    };
  }

  private findBestRule(folded: string): MockActionRule | undefined {
    let bestRule: MockActionRule | undefined;
    let bestScore = -1;

    for (const rule of this.rules) {
      for (const trigger of rule.triggers) {
        const foldedTrigger = foldPhrase(trigger);
        const score = 100 + foldedTrigger.length;
        if (score > bestScore && hasWordOrPhrase(folded, foldedTrigger)) {
          bestScore = score;
          bestRule = rule;
        }
      }
      if (rule.standaloneResources !== undefined) {
        for (const resource of rule.standaloneResources) {
          const foldedResource = foldPhrase(resource);
          const score = 70 + foldedResource.length;
          if (score > bestScore && hasFuzzyWordOrPhrase(folded, foldedResource)) {
            bestScore = score;
            bestRule = rule;
          }
        }
      }
      if (rule.resourceKeywords !== undefined) {
        const hasVerb =
          rule.actionVerbs === undefined ||
          rule.actionVerbs.some((verb) => hasFuzzyWordOrPhrase(folded, verb));
        if (hasVerb) {
          for (const resource of rule.resourceKeywords) {
            const foldedResource = foldPhrase(resource);
            const score = 50 + foldedResource.length;
            if (score > bestScore && hasFuzzyWordOrPhrase(folded, foldedResource)) {
              bestScore = score;
              bestRule = rule;
            }
          }
        }
      }
    }

    return bestRule;
  }

  private buildForEntry(
    utterance: string,
    source: string,
    folded: string,
    entry: ActionCatalogEntry,
    rule?: MockActionRule,
  ): {
    readonly fields: Record<string, unknown>;
    readonly mentions: { readonly field: string; readonly text: string; readonly quantity?: number }[];
    readonly timeExpression?: string;
  } {
    const { fields, mentions } = extractClauses(source, folded, entry, rule);

    const emailField = entry.fields.find((field) => field.type === 'email');
    if (emailField !== undefined) {
      const existingEmail = fields[emailField.key];
      const emailSource = typeof existingEmail === 'string' ? existingEmail : source;
      const emailMatch = EMAIL_RE.exec(emailSource);
      if (emailMatch !== null) {
        fields[emailField.key] = emailMatch[0];
      }
    }

    for (const field of entry.fields) {
      if (field.type !== 'enum' || fields[field.key] !== undefined) {
        continue;
      }
      if (field.enumOptions !== undefined) {
        const optionMatch = field.enumOptions.find(
          (option) =>
            hasWordOrPhrase(folded, option.label) || hasWordOrPhrase(folded, option.value),
        );
        if (optionMatch !== undefined) {
          fields[field.key] = optionMatch.value;
        }
        continue;
      }
      if (field.enumValues !== undefined) {
        const valueMatch = field.enumValues.find((value) => hasWordOrPhrase(folded, value));
        if (valueMatch !== undefined) {
          fields[field.key] = valueMatch;
        }
      }
    }

    for (const field of entry.fields) {
      if (field.type !== 'boolean' || fields[field.key] !== undefined) {
        continue;
      }
      const labelTokens = foldPhrase(field.label)
        .split(' ')
        .filter((token) => token.length > 0);
      const keyword = labelTokens[labelTokens.length - 1];
      if (keyword === undefined) {
        continue;
      }
      if (hasWordOrPhrase(folded, `no ${keyword}`)) {
        fields[field.key] = false;
      } else if (hasWordOrPhrase(folded, keyword)) {
        fields[field.key] = true;
      }
    }

    const hasDateRange = entry.fields.some((field) => field.type === 'dateRange');
    return hasDateRange && hasDateOrPeriodCue(folded)
      ? { fields, mentions, timeExpression: utterance }
      : { fields, mentions };
  }
}
