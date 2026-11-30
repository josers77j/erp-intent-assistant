export const messages = {
  accessTenantLocked:
    'El asistente no está incluido en el plan de tu empresa. Contacta a tu administrador para activarlo.',
  accessAssistantMissing: 'No tienes permiso para usar el asistente.',
  accessPermissionMissing: 'No tienes permiso para realizar esta acción.',
} as const satisfies Record<string, string>;
