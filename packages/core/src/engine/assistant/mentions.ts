import { formatMessage, messages } from '../../i18n/es.js';
import type { ModelExtraction } from '../../model/extraction.js';
import type { AnyActionSchema } from '../../schema/types.js';
import { resolvePeriod, type Assumption } from '../dates/resolve-period.js';
import { resolveEntity } from '../disambiguation/resolve-entity.js';
import { applyPatch, type DraftState } from '../drafts/drafts.js';
import type { EngineContext, EntityProvider, PendingEntity, SessionState } from './types.js';

interface LineItemEntry {
  readonly productId: string;
  readonly quantity: number;
}

function readLineItems(raw: unknown): LineItemEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: LineItemEntry[] = [];
  for (const item of raw) {
    if (
      typeof item === 'object' &&
      item !== null &&
      'productId' in item &&
      'quantity' in item &&
      typeof item.productId === 'string' &&
      typeof item.quantity === 'number'
    ) {
      items.push({ productId: item.productId, quantity: item.quantity });
    }
  }
  return items;
}

export function applyMentionsAndDates(
  schema: AnyActionSchema,
  draft: DraftState,
  session: SessionState,
  extraction: ModelExtraction,
  entities: EntityProvider,
  ctx: EngineContext,
): SessionState {
  const fieldMap = new Map(schema.fields.map((field) => [field.key, field]));
  const patch: Record<string, unknown> = {};
  const workingValues: Record<string, unknown> = { ...draft.values };
  const nextQueue: PendingEntity[] = [...session.entityQueue];
  const nextNotes: string[] = [...session.notes];
  let nextAssumptions: readonly Assumption[] = session.assumptions;

  for (const mention of extraction.mentions) {
    const field = fieldMap.get(mention.field);
    if (field === undefined || field.entity === undefined) {
      continue;
    }
    if (field.type !== 'entityRef' && field.type !== 'lineItems') {
      continue;
    }

    const resolution = resolveEntity(mention.text, field.entity, entities.list(field.entity));
    if (resolution.status === 'not_found') {
      nextNotes.push(formatMessage(messages.entityNotFound, { text: mention.text }));
      continue;
    }

    if (field.type === 'entityRef') {
      if (resolution.status === 'resolved') {
        patch[field.key] = resolution.record.id;
        workingValues[field.key] = resolution.record.id;
      } else {
        nextQueue.push({
          field: field.key,
          text: mention.text,
          candidates: resolution.candidates,
        });
      }
      continue;
    }

    const quantity = mention.quantity ?? 1;
    if (resolution.status === 'resolved') {
      const current = readLineItems(workingValues[field.key]);
      const updated = [...current, { productId: resolution.record.id, quantity }];
      patch[field.key] = updated;
      workingValues[field.key] = updated;
    } else {
      nextQueue.push({
        field: field.key,
        text: mention.text,
        quantity,
        candidates: resolution.candidates,
      });
    }
  }

  if (extraction.timeExpression !== undefined) {
    for (const field of schema.fields) {
      if (field.type !== 'dateRange') {
        continue;
      }
      const period = resolvePeriod(
        extraction.timeExpression,
        ctx.zone !== undefined ? { now: ctx.now, zone: ctx.zone } : { now: ctx.now },
      );
      if (period.status === 'resolved') {
        patch[field.key] = period.range;
        nextAssumptions = period.assumptions;
      } else {
        nextNotes.push(formatMessage(messages.invalidPeriod, { text: extraction.timeExpression }));
        break;
      }
    }
  }

  const patched = applyPatch(schema, draft, patch);
  return {
    draft: patched.draft,
    pending: session.pending,
    entityQueue: nextQueue,
    assumptions: nextAssumptions,
    notes: nextNotes,
  };
}

export function appendLineItem(
  currentValue: unknown,
  productId: string,
  quantity: number,
): readonly LineItemEntry[] {
  return [...readLineItems(currentValue), { productId, quantity }];
}
