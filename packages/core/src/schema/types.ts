import type { z } from 'zod';
import type { Permission } from '../access/permissions.js';

export type ModuleId = 'users' | 'suppliers' | 'purchases' | 'sales' | 'reports';

export type ActionKind = 'mutation' | 'query';

export type FieldType =
  | 'string'
  | 'email'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'date'
  | 'dateRange'
  | 'entityRef'
  | 'lineItems';

export type EntityKind = 'customer' | 'supplier' | 'product' | 'role';

/**
 * Base record constraint for action drafts.
 *
 * Draft types MUST be declared as `type` aliases (for example `type FooDraft = z.infer<typeof fooSchema>`)
 * rather than `interface` declarations so TypeScript treats them as assignable to `DraftRecord`.
 */
export type DraftRecord = Record<string, unknown>;

export interface EnumOption {
  readonly value: string;
  readonly label: string;
}

export interface SectionSpec {
  readonly id: string;
  readonly label: string;
}

export type QuickValue = string | number | boolean;

export interface QuickOption {
  readonly value: QuickValue;
  readonly label: string;
}

export interface FieldSpec<TDraft extends DraftRecord> {
  readonly key: Extract<keyof TDraft, string>;
  readonly label: string;
  readonly section: string;
  readonly type: FieldType;
  readonly required: boolean;
  requiredWhen?(draft: Partial<TDraft>): boolean;
  readonly entity?: EntityKind;
  readonly enumValues?: readonly EnumOption[];
  readonly hint?: string;
  readonly example?: string;
}

export interface ConditionalRule<TDraft extends DraftRecord> {
  readonly id: string;
  readonly question: string;
  readonly field: Extract<keyof TDraft, string>;
  readonly options: readonly QuickOption[];
  isPending(draft: Partial<TDraft>): boolean;
  requiredFieldsFor(answer: QuickValue): readonly Extract<keyof TDraft, string>[];
}

export interface ActionSchema<TDraft extends DraftRecord> {
  readonly id: string;
  readonly module: ModuleId;
  readonly kind: ActionKind;
  readonly requiredPermission: Permission;
  readonly description: string;
  readonly examples: readonly string[];
  readonly sections: readonly SectionSpec[];
  readonly fields: readonly FieldSpec<TDraft>[];
  readonly draftSchema: z.ZodType<TDraft>;
  readonly conditionalRules?: readonly ConditionalRule<TDraft>[];
}

export type AnyActionSchema = ActionSchema<DraftRecord>;

export interface ActionCatalogFieldEntry {
  readonly key: string;
  readonly type: FieldType;
  readonly label: string;
  readonly required: boolean;
  readonly enumValues?: readonly string[];
  readonly enumOptions?: readonly EnumOption[];
}

export interface ActionCatalogEntry {
  readonly id: string;
  readonly kind: ActionKind;
  readonly description: string;
  readonly examples: readonly string[];
  readonly sections: readonly string[];
  readonly fields: readonly ActionCatalogFieldEntry[];
}
