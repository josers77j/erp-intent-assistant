export const messages = {
  accessTenantLocked:
    'El asistente no está incluido en el plan de tu empresa. Contacta a tu administrador para activarlo.',
  accessAssistantMissing: 'No tienes permiso para usar el asistente.',
  accessPermissionMissing: 'No tienes permiso para realizar esta acción.',
  validationRequired: 'Este campo es obligatorio.',
  validationInvalidEmail: 'El correo electrónico no tiene un formato válido.',
  validationInvalidEnum: 'La opción ingresada no es válida.',
  validationInvalidBoolean: 'Debe indicarse Sí o No.',
  validationInvalidNumber: 'Debe ser un número válido.',
  validationInvalidDate: 'La fecha no tiene un formato válido.',
  validationInvalidDateRange: 'El período no tiene un formato válido.',
  validationInvalidLineItems: 'El detalle de productos no tiene un formato válido.',
  validationInvalidValue: 'El valor no es válido.',
  invalidPeriod:
    'No reconocí el período «{text}». Ejemplo válido: mayo 2026 o del 01/05/2026 al 31/05/2026.',
  assumptionYear: 'Año',
  assumptionFrom: 'Desde',
  assumptionTo: 'Hasta',
  assumptionFuturePeriod: 'El periodo aún no ha ocurrido; puedes cambiar el año.',
  notUnderstood:
    'No entendí la instrucción. Indica qué deseas hacer, por ejemplo: «crear proveedor…» o «reporte de ventas de mayo».',
  restrictedActionAccess:
    'No tienes permiso para acceder a esta operación ({action}). Para acceder necesitas permisos por parte del administrador; ponte en contacto con él.',
  unknownErpAction:
    'No encontré esa operación en el sistema. ¿Te referías a otra cosa diferente? Estas son las opciones disponibles para tu perfil:',
  offTopicRejected:
    'Solo puedo ayudarte con operaciones del ERP disponibles para tu perfil ({modules}).',
  quotaExceededFree:
    'Has alcanzado el límite de tu plan gratuito ({used}/{limit} créditos). Activa el modo Pago por uso o actualiza tu plan para seguir usando la IA.',
  quotaExceededPayg:
    'Has alcanzado el tope máximo de consumo configurado ({used}/{limit} créditos). Aumenta tu límite para continuar usando la IA.',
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
