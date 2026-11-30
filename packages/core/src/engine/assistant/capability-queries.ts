import type { AnyActionSchema, DraftRecord, FieldSpec, QuickOption } from '../../schema/types.js';
import { normalizeText } from '../shared/text.js';
import { MODULE_LABELS_ES, findMatchingSchema } from './fallback-classifier.js';
import type { AssistantTurn } from './types.js';

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const DATA_MARKER_RE = /(?:\b(?:nit|nrc)\s+\d|\bcon\s+\d+\s+[a-z])/i;

const DATA_REQUIREMENTS_RE =
  /(?:(?:que|cuales)\s+(?:datos?|campos?|informacion|parametros?)|(?:que|cuales)\s+(?:necesito|necesitas|debo\s+pasar|te\s+(?:debo|tengo\s+que)\s+pasar|pide|requiere)|como\s+(?:creo|genero|registro|hago|saco))\b/;

const REPORTS_QUERY_RE =
  /(?:(?:que|cuales)\s+(?:tipos?\s+de\s+)?reportes?|reportes?\s+(?:puedo|tengo|hay|disponibles))/;

const CAPABILITIES_QUERY_RE =
  /(?:(?:a\s+)?(?:que|cuales)\s+modulos?|(?:que|cuales)\s+(?:acciones?|operaciones?|cosas?)|que\s+(?:puedo|puedes)\s+hacer|(?:que|cuales)\s+permisos?\s+(?:tengo|activos)|^ayuda$)/;

const PERMISSION_CHECK_RE =
  /^(?:(?:hola|buenos dias|buenas tardes|buenas noches)\s+)?(?:puedo|tengo\s+permiso|tengo\s+acceso|me\s+permites|se\s+puede)\b/;

function describeAction(schema: AnyActionSchema): string {
  return schema.description.replace(/\.$/, '');
}

function toSuggestions(schemas: readonly AnyActionSchema[]): readonly QuickOption[] {
  return schemas.map((schema) => ({
    value: schema.examples[0] ?? schema.description,
    label: describeAction(schema),
  }));
}

function formatFieldBullet(field: FieldSpec<DraftRecord>): string {
  const details: string[] = [];
  if (field.enumValues !== undefined && field.enumValues.length > 0) {
    details.push(`Opciones: ${field.enumValues.map((opt) => opt.label).join(', ')}`);
  }
  if (field.example !== undefined) {
    details.push(`Ej.: \`${field.example}\``);
  }
  const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
  return `- **${field.label}**${suffix}`;
}

function buildFieldRequirementsMessage(schema: AnyActionSchema): string {
  const lines: string[] = [`Para **${describeAction(schema).toLowerCase()}**, necesitas estos datos:`];
  const conditionalKeys = new Set<string>();

  if (schema.conditionalRules !== undefined) {
    for (const rule of schema.conditionalRules) {
      conditionalKeys.add(rule.field);
      for (const option of rule.options) {
        for (const reqKey of rule.requiredFieldsFor(option.value)) {
          conditionalKeys.add(reqKey);
        }
      }
    }
  }

  const requiredFields = schema.fields.filter(
    (field) => field.required && !conditionalKeys.has(field.key),
  );
  if (requiredFields.length > 0) {
    lines.push('', '**Obligatorios:**');
    for (const field of requiredFields) {
      lines.push(formatFieldBullet(field));
    }
  }

  if (schema.conditionalRules !== undefined && schema.conditionalRules.length > 0) {
    const fieldByKey = new Map(schema.fields.map((field) => [field.key, field]));
    for (const rule of schema.conditionalRules) {
      const ruleLines: string[] = [];
      for (const option of rule.options) {
        const extraKeys = rule.requiredFieldsFor(option.value);
        if (extraKeys.length > 0) {
          const labels = extraKeys.map((key) => fieldByKey.get(key)?.label ?? key).join(', ');
          ruleLines.push(`- Si respondes **${option.label}** a *${rule.question}*: ${labels}`);
        }
      }
      if (ruleLines.length > 0) {
        lines.push('', '**Condicionales:**', ...ruleLines);
      }
    }
  }

  const optionalFields = schema.fields.filter(
    (field) => !field.required && !conditionalKeys.has(field.key),
  );
  if (optionalFields.length > 0) {
    lines.push('', '**Opcionales:**');
    for (const field of optionalFields) {
      lines.push(formatFieldBullet(field));
    }
  }

  const example = schema.examples[0];
  if (example !== undefined) {
    lines.push('', `**Ejemplo:** «${example}»`);
  }

  return lines.join('\n');
}

export function answerCapabilityQuery(
  utterance: string,
  allSchemas: readonly AnyActionSchema[],
  allowedSchemas: readonly AnyActionSchema[],
): AssistantTurn | null {
  if (EMAIL_RE.test(utterance) || DATA_MARKER_RE.test(utterance)) {
    return null;
  }

  const norm = normalizeText(utterance);
  if (norm.length === 0) {
    return null;
  }

  const allowedIds = new Set(allowedSchemas.map((schema) => schema.id));
  const restrictedSchemas = allSchemas.filter((schema) => !allowedIds.has(schema.id));

  if (DATA_REQUIREMENTS_RE.test(norm)) {
    const allowedMatch = findMatchingSchema(utterance, allowedSchemas);
    if (allowedMatch !== null) {
      const actionDesc = describeAction(allowedMatch);
      return {
        status: 'info',
        message: buildFieldRequirementsMessage(allowedMatch),
        suggestions: [
          {
            value: allowedMatch.examples[0] ?? allowedMatch.description,
            label: `Iniciar: ${actionDesc}`,
          },
        ],
      };
    }

    const restrictedMatch = findMatchingSchema(utterance, restrictedSchemas);
    if (restrictedMatch !== null) {
      return {
        status: 'info',
        message: `No tienes habilitado el permiso para **${describeAction(restrictedMatch).toLowerCase()}**, por lo que no puedo mostrarte sus datos ni iniciarlo. Si lo necesitas, solicita el permiso a tu administrador.`,
      };
    }

    const suggestions = toSuggestions(allowedSchemas);
    return {
      status: 'info',
      message: 'Indica sobre cuál de estas operaciones quieres conocer los datos requeridos:',
      ...(suggestions.length > 0 ? { suggestions } : {}),
    };
  }

  if (REPORTS_QUERY_RE.test(norm)) {
    const reportSchemas = allowedSchemas.filter(
      (schema) => schema.module === 'reports' || schema.kind === 'query',
    );
    if (reportSchemas.length === 0) {
      return {
        status: 'info',
        message:
          'Por el momento no tienes permisos habilitados para generar reportes. Puedes solicitar acceso a tu administrador.',
      };
    }
    const bullets = reportSchemas.map((schema) => {
      const example = schema.examples[0];
      return example !== undefined
        ? `- **${describeAction(schema)}** (Ej.: «${example}»)`
        : `- **${describeAction(schema)}**`;
    });
    return {
      status: 'info',
      message: `Con tu perfil actual puedes generar estos reportes:\n\n${bullets.join('\n')}`,
      suggestions: toSuggestions(reportSchemas),
    };
  }

  if (CAPABILITIES_QUERY_RE.test(norm)) {
    const modules = [...new Set(allowedSchemas.map((schema) => MODULE_LABELS_ES[schema.module]))].join(
      ', ',
    );
    const bullets = allowedSchemas.map((schema) => `- **${describeAction(schema)}**`);
    const suggestions = toSuggestions(allowedSchemas);
    return {
      status: 'info',
      message: `Tienes acceso a los módulos: **${modules}**.\n\nOperaciones permitidas para tu perfil:\n${bullets.join('\n')}`,
      ...(suggestions.length > 0 ? { suggestions } : {}),
    };
  }

  if (PERMISSION_CHECK_RE.test(norm)) {
    const allowedMatch = findMatchingSchema(utterance, allowedSchemas);
    if (allowedMatch !== null) {
      const actionDesc = describeAction(allowedMatch);
      const example = allowedMatch.examples[0] ?? allowedMatch.description;
      return {
        status: 'info',
        message: `Sí, tienes permiso para **${actionDesc.toLowerCase()}**. Puedes iniciarlo directamente diciendo, por ejemplo: «${example}».`,
        suggestions: [{ value: example, label: `Iniciar: ${actionDesc}` }],
      };
    }

    const restrictedMatch = findMatchingSchema(utterance, restrictedSchemas);
    if (restrictedMatch !== null) {
      return {
        status: 'info',
        message: `Por el momento no tienes permiso para **${describeAction(restrictedMatch).toLowerCase()}**. Para acceder necesitas que tu administrador habilite ese permiso; puedes ponerte en contacto con él.`,
      };
    }

    const suggestions = toSuggestions(allowedSchemas);
    return {
      status: 'info',
      message:
        'Esa operación no está disponible en el asistente. Con tu perfil actual puedes realizar:',
      ...(suggestions.length > 0 ? { suggestions } : {}),
    };
  }

  return null;
}
