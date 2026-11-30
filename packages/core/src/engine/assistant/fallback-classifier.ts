import { formatMessage, messages } from '../../i18n/es.js';
import type { AnyActionSchema, ModuleId, QuickOption } from '../../schema/types.js';
import { levenshtein, normalizeText } from '../shared/text.js';
import type { AssistantTurn } from './types.js';

const MODULE_KEYWORDS: Readonly<Record<ModuleId, readonly string[]>> = {
  users: ['usuario', 'usuarios', 'cuenta', 'cuentas', 'cajero', 'vendedor', 'administrador'],
  suppliers: ['proveedor', 'proveedores', 'suplidor', 'suplidores'],
  purchases: ['compra', 'compras', 'orden de compra', 'ordenes de compra', 'pedido de compra'],
  sales: ['venta', 'ventas', 'orden de venta', 'ordenes de venta', 'pedido de venta'],
  reports: ['reporte', 'reportes', 'informe', 'informes', 'resumen'],
};

export const MODULE_LABELS_ES: Readonly<Record<ModuleId, string>> = {
  users: 'usuarios',
  suppliers: 'proveedores',
  purchases: 'compras',
  sales: 'ventas',
  reports: 'reportes',
};

const ERP_INTENT_KEYWORDS: readonly string[] = [
  'crear',
  'crea',
  'generar',
  'genera',
  'registrar',
  'registra',
  'agregar',
  'agrega',
  'nuevo',
  'nueva',
  'editar',
  'edita',
  'modificar',
  'modifica',
  'actualizar',
  'actualiza',
  'eliminar',
  'elimina',
  'borrar',
  'borra',
  'guardar',
  'guarda',
  'consultar',
  'consulta',
  'ver',
  'listar',
  'lista',
  'mostrar',
  'muestra',
  'exportar',
  'descargar',
  'orden',
  'factura',
  'facturas',
  'cliente',
  'clientes',
  'producto',
  'productos',
  'inventario',
  'bodega',
  'bodegas',
  'cotizacion',
  'cotizaciones',
  'sucursal',
  'sucursales',
  'empleado',
  'empleados',
  'nomina',
  'caja',
  'credito',
  'abono',
  'pago',
  'pagos',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(normalized: string, keyword: string): boolean {
  const escaped = escapeRegExp(keyword);
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

export function matchesKeywordFuzzy(normalized: string, keyword: string): boolean {
  if (matchesKeyword(normalized, keyword)) {
    return true;
  }
  if (keyword.includes(' ') || keyword.length < 5) {
    return false;
  }
  const maxDistance = keyword.length >= 8 ? 2 : 1;
  const tokens = normalized.split(' ').filter((token) => token.length >= 5);
  return tokens.some(
    (token) =>
      Math.abs(token.length - keyword.length) <= maxDistance &&
      levenshtein(token, keyword) <= maxDistance,
  );
}

function matchesModule(normalized: string, moduleId: ModuleId): boolean {
  return MODULE_KEYWORDS[moduleId].some((kw) => matchesKeywordFuzzy(normalized, kw));
}

export function findMatchingSchema(
  utterance: string,
  schemas: readonly AnyActionSchema[],
): AnyActionSchema | null {
  const norm = normalizeText(utterance);
  if (matchesModule(norm, 'reports')) {
    const reportSchema = schemas.find((schema) => schema.module === 'reports');
    if (reportSchema !== undefined) {
      return reportSchema;
    }
  }
  for (const schema of schemas) {
    if (matchesModule(norm, schema.module)) {
      return schema;
    }
  }
  return null;
}

export function formatRestrictedActionMessage(schema: AnyActionSchema): string {
  const actionLabel = schema.description.replace(/\.$/, '').toLowerCase();
  return formatMessage(messages.restrictedActionAccess, { action: actionLabel });
}

export function classifyUnknownUtterance(
  utterance: string,
  allSchemas: readonly AnyActionSchema[],
  allowedSchemas: readonly AnyActionSchema[],
): AssistantTurn {
  const norm = normalizeText(utterance);
  const allowedIds = new Set(allowedSchemas.map((schema) => schema.id));
  const restrictedSchemas = allSchemas.filter((schema) => !allowedIds.has(schema.id));

  const restrictedMatch = findMatchingSchema(utterance, restrictedSchemas);
  if (restrictedMatch !== null) {
    return {
      status: 'forbidden',
      message: formatRestrictedActionMessage(restrictedMatch),
      httpStatus: 403,
    };
  }

  if (ERP_INTENT_KEYWORDS.some((kw) => matchesKeyword(norm, kw))) {
    const suggestions: QuickOption[] = allowedSchemas.map((schema) => ({
      value: schema.examples[0] ?? schema.description,
      label: schema.description.replace(/\.$/, ''),
    }));
    return {
      status: 'not_understood',
      message: messages.unknownErpAction,
      ...(suggestions.length > 0 ? { suggestions } : {}),
    };
  }

  const modules = [...new Set(allowedSchemas.map((schema) => MODULE_LABELS_ES[schema.module]))].join(
    ', ',
  );
  return {
    status: 'not_understood',
    message: formatMessage(messages.offTopicRejected, { modules }),
  };
}
