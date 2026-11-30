import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { TenantContext, UserContext } from '../access/permissions.js';
import {
  ActionRegistry,
  DuplicateActionError,
  InvalidActionSchemaError,
  UnknownActionError,
  defineAction,
  type AnyActionSchema,
  type QuickValue,
} from './index.js';

const supplierDraftSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  isTaxpayer: z.boolean(),
  nit: z.string().optional(),
  nrc: z.string().optional(),
});

type SupplierDraft = z.infer<typeof supplierDraftSchema>;

const supplierCreateAction = defineAction<SupplierDraft>({
  id: 'suppliers.create',
  module: 'suppliers',
  kind: 'mutation',
  requiredPermission: 'suppliers.create',
  description: 'Crear un nuevo proveedor en el catálogo.',
  examples: ['crear proveedor X, correo ventas@x.com'],
  sections: [
    { id: 'general', label: 'Datos generales' },
    { id: 'fiscal', label: 'Información fiscal' },
  ],
  fields: [
    { key: 'name', label: 'Nombre', section: 'general', type: 'string', required: true },
    { key: 'email', label: 'Correo', section: 'general', type: 'email', required: true },
    {
      key: 'isTaxpayer',
      label: '¿Es contribuyente?',
      section: 'fiscal',
      type: 'boolean',
      required: true,
    },
    {
      key: 'nit',
      label: 'NIT',
      section: 'fiscal',
      type: 'string',
      required: false,
      requiredWhen(draft) {
        return draft.isTaxpayer === true;
      },
    },
    {
      key: 'nrc',
      label: 'NRC',
      section: 'fiscal',
      type: 'string',
      required: false,
      requiredWhen(draft) {
        return draft.isTaxpayer === true;
      },
    },
  ],
  draftSchema: supplierDraftSchema,
  conditionalRules: [
    {
      id: 'supplier.isTaxpayer',
      question: '¿Es contribuyente?',
      field: 'isTaxpayer',
      options: [
        { value: true, label: 'Sí' },
        { value: false, label: 'No' },
      ],
      isPending(draft) {
        return draft.isTaxpayer === undefined;
      },
      requiredFieldsFor(answer: QuickValue) {
        return answer === true ? ['nit', 'nrc'] : [];
      },
    },
  ],
});

const salesReportSchema = z.object({
  period: z.string().min(1),
});

type SalesReportDraft = z.infer<typeof salesReportSchema>;

const salesReportAction = defineAction<SalesReportDraft>({
  id: 'reports.sales',
  module: 'reports',
  kind: 'query',
  requiredPermission: 'reports.view',
  description: 'Consultar el reporte de ventas.',
  examples: ['necesito el reporte de ventas de mayo'],
  sections: [{ id: 'filters', label: 'Filtros' }],
  fields: [
    { key: 'period', label: 'Período', section: 'filters', type: 'dateRange', required: true },
  ],
  draftSchema: salesReportSchema,
});

describe('ActionRegistry', () => {
  it('registers, retrieves, requires, and lists action schemas', () => {
    const registry = new ActionRegistry();
    registry.register(supplierCreateAction);
    registry.register(salesReportAction);

    expect(registry.get('suppliers.create')?.id).toBe('suppliers.create');
    expect(registry.require('reports.sales').kind).toBe('query');
    expect(registry.list()).toHaveLength(2);
  });

  it('throws DuplicateActionError and UnknownActionError appropriately', () => {
    const registry = new ActionRegistry();
    registry.register(supplierCreateAction);

    expect(() => registry.register(supplierCreateAction)).toThrow(DuplicateActionError);
    expect(() => registry.require('missing.action')).toThrow(UnknownActionError);
    expect(registry.get('missing.action')).toBeUndefined();
  });

  it('rejects invalid schemas (unknown section, empty enum, rule on unknown field)', () => {
    const registry = new ActionRegistry();

    const badSection = defineAction({
      ...salesReportAction,
      id: 'bad.section',
      fields: [{ key: 'period', label: 'Período', section: 'ghost', type: 'string', required: true }],
    });
    expect(() => registry.register(badSection)).toThrow(InvalidActionSchemaError);

    const badEnum = defineAction({
      ...salesReportAction,
      id: 'bad.enum',
      fields: [
        { key: 'period', label: 'Período', section: 'filters', type: 'enum', required: true },
      ],
    });
    expect(() => registry.register(badEnum)).toThrow(InvalidActionSchemaError);

    const badRule = defineAction({
      ...salesReportAction,
      id: 'bad.rule',
      conditionalRules: [
        {
          id: 'rule.ghost',
          question: '¿Aplica?',
          field: 'period',
          options: [{ value: true, label: 'Sí' }],
          isPending: () => false,
          requiredFieldsFor: () => [],
        },
      ],
    });
    expect(() => registry.register(badRule)).toThrow(InvalidActionSchemaError);

    const unknownRuleField: AnyActionSchema = {
      id: 'bad.rule.field',
      module: 'suppliers',
      kind: 'mutation',
      requiredPermission: 'suppliers.create',
      description: 'Acción con regla inválida.',
      examples: [],
      sections: [{ id: 'general', label: 'General' }],
      fields: [{ key: 'name', label: 'Nombre', section: 'general', type: 'string', required: true }],
      draftSchema: z.object({ name: z.string() }),
      conditionalRules: [
        {
          id: 'rule.unknown',
          question: '¿Aplica?',
          field: 'nonExistent',
          options: [
            { value: true, label: 'Sí' },
            { value: false, label: 'No' },
          ],
          isPending: () => false,
          requiredFieldsFor: () => [],
        },
      ],
    };
    expect(() => registry.register(unknownRuleField)).toThrow(InvalidActionSchemaError);
  });

  it('filters allowed actions by tenant plan and user permissions', () => {
    const registry = new ActionRegistry();
    registry.register(supplierCreateAction);
    registry.register(salesReportAction);

    const lockedTenant: TenantContext = { tenantId: 't1', plan: 'LOCKED' };
    const promoTenant: TenantContext = { tenantId: 't2', plan: 'PROMO_INCLUDED' };

    const adminUser: UserContext = {
      userId: 'u1',
      permissions: ['assistant.access', 'suppliers.create', 'reports.view'],
    };
    const noAssistantUser: UserContext = {
      userId: 'u2',
      permissions: ['suppliers.create', 'reports.view'],
    };
    const reporterUser: UserContext = {
      userId: 'u3',
      permissions: ['assistant.access', 'reports.view'],
    };

    expect(registry.listAllowed(lockedTenant, adminUser)).toEqual([]);
    expect(registry.listAllowed(promoTenant, noAssistantUser)).toEqual([]);
    expect(registry.listAllowed(promoTenant, reporterUser).map((a) => a.id)).toEqual([
      'reports.sales',
    ]);
    expect(registry.listAllowed(promoTenant, adminUser).map((a) => a.id)).toEqual([
      'suppliers.create',
      'reports.sales',
    ]);
  });

  it('serializes JSON-safe action catalog entries and evaluates conditional rules', () => {
    const registry = new ActionRegistry();
    registry.register(supplierCreateAction);

    const catalog = registry.toCatalog(registry.list());
    const roundtrip = JSON.parse(JSON.stringify(catalog)) as unknown;
    expect(roundtrip).toEqual(catalog);
    expect(catalog[0]).toEqual({
      id: 'suppliers.create',
      kind: 'mutation',
      description: 'Crear un nuevo proveedor en el catálogo.',
      examples: ['crear proveedor X, correo ventas@x.com'],
      sections: ['general', 'fiscal'],
      fields: [
        { key: 'name', type: 'string', label: 'Nombre', required: true },
        { key: 'email', type: 'email', label: 'Correo', required: true },
        { key: 'isTaxpayer', type: 'boolean', label: '¿Es contribuyente?', required: true },
        { key: 'nit', type: 'string', label: 'NIT', required: false },
        { key: 'nrc', type: 'string', label: 'NRC', required: false },
      ],
    });

    const rule = supplierCreateAction.conditionalRules?.[0];
    expect(rule).toBeDefined();
    expect(rule?.requiredFieldsFor(true)).toEqual(['nit', 'nrc']);
    expect(rule?.requiredFieldsFor(false)).toEqual([]);

    const enumAction = defineAction({
      id: 'enum.sample',
      module: 'users',
      kind: 'mutation',
      requiredPermission: 'users.create',
      description: 'Acción con enum.',
      examples: [],
      sections: [{ id: 'general', label: 'General' }],
      fields: [
        {
          key: 'status',
          label: 'Estado',
          section: 'general',
          type: 'enum',
          required: true,
          enumValues: [
            { value: 'active', label: 'Activo' },
            { value: 'inactive', label: 'Inactivo' },
          ],
        },
      ],
      draftSchema: z.object({ status: z.enum(['active', 'inactive']) }),
    });
    const enumRegistry = new ActionRegistry();
    enumRegistry.register(enumAction);
    const enumCatalog = enumRegistry.toCatalog(enumRegistry.list());
    expect(JSON.parse(JSON.stringify(enumCatalog))).toEqual(enumCatalog);
    expect(enumCatalog[0]?.fields[0]).toEqual({
      key: 'status',
      type: 'enum',
      label: 'Estado',
      required: true,
      enumValues: ['active', 'inactive'],
      enumOptions: [
        { value: 'active', label: 'Activo' },
        { value: 'inactive', label: 'Inactivo' },
      ],
    });
  });
});
