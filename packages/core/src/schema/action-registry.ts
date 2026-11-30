import { checkActionAccess, checkAssistantAccess } from '../access/access-policy.js';
import type { TenantContext, UserContext } from '../access/permissions.js';
import {
  DuplicateActionError,
  InvalidActionSchemaError,
  UnknownActionError,
} from './errors.js';
import type { ActionCatalogEntry, ActionCatalogFieldEntry, AnyActionSchema } from './types.js';

function validateSchema(schema: AnyActionSchema): void {
  const actionId = schema.id.trim();
  if (actionId.length === 0) {
    throw new InvalidActionSchemaError(schema.id, 'action id must be non-empty');
  }

  const sectionIds = new Set<string>();
  for (const section of schema.sections) {
    if (section.id.trim().length === 0) {
      throw new InvalidActionSchemaError(schema.id, 'section id must be non-empty');
    }
    if (sectionIds.has(section.id)) {
      throw new InvalidActionSchemaError(schema.id, `duplicate section "${section.id}"`);
    }
    sectionIds.add(section.id);
  }

  const fieldKeys = new Set<string>();
  for (const field of schema.fields) {
    if (fieldKeys.has(field.key)) {
      throw new InvalidActionSchemaError(schema.id, `duplicate field key "${field.key}"`);
    }
    fieldKeys.add(field.key);

    if (!sectionIds.has(field.section)) {
      throw new InvalidActionSchemaError(
        schema.id,
        `field "${field.key}" references unknown section "${field.section}"`,
      );
    }

    if (field.type === 'enum' && (field.enumValues === undefined || field.enumValues.length === 0)) {
      throw new InvalidActionSchemaError(
        schema.id,
        `enum field "${field.key}" must define non-empty enumValues`,
      );
    }

    if (
      (field.type === 'entityRef' || field.type === 'lineItems') &&
      field.entity === undefined
    ) {
      throw new InvalidActionSchemaError(
        schema.id,
        `field "${field.key}" of type "${field.type}" must declare an entity`,
      );
    }
  }

  if (schema.conditionalRules !== undefined) {
    for (const rule of schema.conditionalRules) {
      if (!fieldKeys.has(rule.field)) {
        throw new InvalidActionSchemaError(
          schema.id,
          `conditional rule "${rule.id}" references unknown field "${rule.field}"`,
        );
      }
      if (rule.options.length < 2) {
        throw new InvalidActionSchemaError(
          schema.id,
          `conditional rule "${rule.id}" must provide at least 2 options`,
        );
      }
    }
  }
}

export class ActionRegistry {
  private readonly schemas = new Map<string, AnyActionSchema>();

  register(schema: AnyActionSchema): void {
    validateSchema(schema);
    if (this.schemas.has(schema.id)) {
      throw new DuplicateActionError(schema.id);
    }
    this.schemas.set(schema.id, schema);
  }

  get(id: string): AnyActionSchema | undefined {
    return this.schemas.get(id);
  }

  require(id: string): AnyActionSchema {
    const found = this.schemas.get(id);
    if (found === undefined) {
      throw new UnknownActionError(id);
    }
    return found;
  }

  list(): readonly AnyActionSchema[] {
    return [...this.schemas.values()];
  }

  listAllowed(tenant: TenantContext, user: UserContext): readonly AnyActionSchema[] {
    if (!checkAssistantAccess(tenant, user).allowed) {
      return [];
    }
    return this.list().filter(
      (schema) => checkActionAccess(tenant, user, schema.requiredPermission).allowed,
    );
  }

  toCatalog(schemas: readonly AnyActionSchema[]): readonly ActionCatalogEntry[] {
    return schemas.map((schema) => ({
      id: schema.id,
      kind: schema.kind,
      description: schema.description,
      examples: [...schema.examples],
      sections: schema.sections.map((section) => section.id),
      fields: schema.fields.map((field): ActionCatalogFieldEntry => {
        if (field.enumValues !== undefined && field.enumValues.length > 0) {
          return {
            key: field.key,
            type: field.type,
            label: field.label,
            required: field.required,
            enumValues: field.enumValues.map((option) => option.value),
            enumOptions: field.enumValues.map((option) => ({
              value: option.value,
              label: option.label,
            })),
          };
        }
        return {
          key: field.key,
          type: field.type,
          label: field.label,
          required: field.required,
        };
      }),
    }));
  }
}
