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
} as const satisfies Record<string, string>;
