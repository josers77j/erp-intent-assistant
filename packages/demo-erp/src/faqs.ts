import type { FaqEntry } from '@erp-intent/core';

export const DEMO_ERP_FAQS: readonly FaqEntry[] = [
  {
    id: 'draft-confirm',
    question: '¿Qué pasa antes y después de confirmar un borrador?',
    keywords: ['borrador', 'confirmar', 'guardar', 'cuando se guarda', 'descartar'],
    answer:
      'Mientras respondes preguntas o editas secciones en el panel derecho, los cambios viven solo en un borrador temporal en memoria. Nada se registra en el ERP hasta que pulsas **Confirmar y crear** (puedes pulsar **Descartar** en cualquier momento para cancelar).',
  },
  {
    id: 'taxpayer',
    question: '¿Qué significa que un proveedor sea contribuyente?',
    keywords: ['contribuyente', 'nit', 'nrc', 'actividad economica', 'datos fiscales'],
    requiredPermission: 'suppliers.create',
    answer:
      'Si marcas que el proveedor **sí** es contribuyente fiscal, el sistema exige obligatoriamente **NIT**, **NRC** y **Actividad económica** antes de permitir guardar. Si eliges **No**, esos campos quedan opcionales.',
  },
  {
    id: 'report-download',
    question: '¿Cómo descargo un reporte en Excel, PDF o JSON y cómo cambio sus fechas?',
    keywords: ['descargar reporte', 'excel', 'pdf', 'json', 'exportar reporte', 'cambiar fechas'],
    requiredPermission: 'reports.view',
    answer:
      'Al generarse la tabla del reporte, haz clic en el chip de fecha (`Desde` / `Hasta`) encima de la tabla para recalcular el período al instante sin gastar créditos (`0` créditos), y luego usa el botón **Descargar ▾** para elegir Excel, PDF y/o JSON directamente desde tu navegador.',
  },
  {
    id: 'permissions',
    question: '¿Cómo funcionan los permisos y qué hago si no tengo acceso a un módulo?',
    keywords: ['sin acceso', 'permisos rbac', 'administrador', 'no tengo permiso', 'restringido'],
    answer:
      'Cada operación verifica dos barreras RBAC: antes de consultar el modelo de IA y justo antes de guardar o consultar el ERP. Si una operación aparece restringida para tu perfil, debes solicitar ese permiso a tu **administrador**.',
  },
  {
    id: 'credits-plans',
    question: '¿Cómo funciona el límite gratuito, los créditos y el pago por uso?',
    keywords: ['limite gratuito', 'plan gratuito', 'pago por uso', 'cuantos creditos', 'cuota'],
    answer:
      'Solo consumen créditos los mensajes nuevos enviados al modelo de IA. Clics en botones rápidos, editar secciones, confirmar borradores, consultas de ayuda/FAQ y descargar reportes cuestan **0 créditos**. En **Plan Gratuito** la IA se bloquea al llegar al tope; en **Pago por uso** continúa contabilizando el consumo extra estimado.',
  },
  {
    id: 'privacy',
    question: '¿Se guardan mis datos o conversaciones en el navegador o en la IA?',
    keywords: ['privacidad', 'se guardan mis datos', 'historial', 'localstorage', 'navegador'],
    answer:
      'Tu sesión y borrador actual viven únicamente en memoria RAM de esta pestaña (`0` almacenamiento en disco o `localStorage`), el modelo de IA no recibe registros ni historial completo del ERP, y al completar o descartar una acción la sesión activa se limpia de inmediato.',
  },
];
