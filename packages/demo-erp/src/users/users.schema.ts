import { defineAction } from '@erp-intent/core';
import { z } from 'zod';

export const userDraftSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['cashier', 'admin', 'seller']),
});

export type UserDraft = z.infer<typeof userDraftSchema>;

export const usersCreateAction = defineAction<UserDraft>({
  id: 'users.create',
  module: 'users',
  kind: 'mutation',
  requiredPermission: 'users.create',
  description: 'Crear un nuevo usuario en el sistema.',
  examples: ['crea el usuario Carlos López correo carlos@demo.test rol caja'],
  sections: [{ id: 'general', label: 'Datos del usuario' }],
  fields: [
    {
      key: 'name',
      label: 'Nombre',
      section: 'general',
      type: 'string',
      required: true,
      example: 'Carlos López',
    },
    {
      key: 'email',
      label: 'Correo',
      section: 'general',
      type: 'email',
      required: true,
      example: 'carlos@empresa.com',
    },
    {
      key: 'role',
      label: 'Rol',
      section: 'general',
      type: 'enum',
      required: true,
      enumValues: [
        { value: 'cashier', label: 'Caja' },
        { value: 'admin', label: 'Administrador' },
        { value: 'seller', label: 'Vendedor' },
      ],
    },
  ],
  draftSchema: userDraftSchema,
});
