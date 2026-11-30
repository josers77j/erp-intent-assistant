export const messages = {
  accessTenantLocked:
    'El asistente no está incluido en el plan de tu empresa. Contacta a tu administrador para activarlo.',
  accessAssistantMissing: 'No tienes permiso para usar el asistente.',
  accessPermissionMissing: 'No tienes permiso para realizar esta acción.',
  validationRequired: 'Este campo es obligatorio.',
  validationInvalidEmail: 'El correo electrónico no es válido.',
  validationInvalidValue: 'El valor no es válido.',
  assumptionYear: 'Año',
  assumptionFrom: 'Desde',
  assumptionTo: 'Hasta',
  assumptionFuturePeriod: 'El periodo aún no ha ocurrido; puedes cambiar el año.',
  notUnderstood:
    'No entendí la instrucción. Indica qué deseas hacer, por ejemplo: «crear proveedor…» o «reporte de ventas de mayo».',
  assistantUnavailable: 'El asistente no está disponible en este momento. Intenta de nuevo.',
  chooseAction: '¿Qué deseas hacer?',
  ambiguousEntity: 'Encontré {count} opciones para «{text}». ¿Cuál deseas usar?',
  entityNotFound: 'No encontré «{text}».',
  missingFields: 'Para continuar faltan: {fields}.',
  invalidFields: 'Revisa estos campos: {fields}.',
  readyToConfirm: 'El borrador está listo. Revísalo y confirma para guardarlo.',
  queryResult: 'Aquí está el resultado.',
  executed: 'Listo, la acción se completó correctamente.',
  discarded: 'Descarté el borrador.',
  invalidChoice: 'Esa opción no es válida. Elige una de las opciones mostradas.',
  noActiveDraft: 'No hay un borrador activo.',
} as const satisfies Record<string, string>;

export function formatMessage(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : match;
  });
}
