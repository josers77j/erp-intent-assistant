import { describe, expect, it } from 'vitest';
import { messages } from '../../i18n/es.js';
import { resolvePeriod } from './index.js';

const NOW = new Date('2026-11-27T18:00:00-06:00');
const ZONE = 'America/El_Salvador';

describe('resolvePeriod', () => {
  it('resolves bare month in the current year with editable assumptions and no future warning for past month', () => {
    const result = resolvePeriod('necesito el reporte de ventas de mayo', {
      now: NOW,
      zone: ZONE,
    });

    expect(result).toEqual({
      status: 'resolved',
      kind: 'month',
      range: { from: '2026-05-01', to: '2026-05-31' },
      assumptions: [
        { key: 'year', label: 'Año', value: '2026', display: '2026', editable: true },
        { key: 'from', label: 'Desde', value: '2026-05-01', display: '01/05/2026', editable: true },
        { key: 'to', label: 'Hasta', value: '2026-05-31', display: '31/05/2026', editable: true },
      ],
    });
  });

  it('resolves explicit year on month without emitting a year assumption', () => {
    for (const phrase of ['mayo del 2025', 'mayo 2025']) {
      const result = resolvePeriod(phrase, { now: NOW, zone: ZONE });
      expect(result).toEqual({
        status: 'resolved',
        kind: 'month',
        range: { from: '2025-05-01', to: '2025-05-31' },
        assumptions: [
          {
            key: 'from',
            label: 'Desde',
            value: '2025-05-01',
            display: '01/05/2025',
            editable: true,
          },
          { key: 'to', label: 'Hasta', value: '2025-05-31', display: '31/05/2025', editable: true },
        ],
      });
    }
  });

  it('attaches a future-period warning when inferred year places the month after today', () => {
    const result = resolvePeriod('diciembre', { now: NOW, zone: ZONE });

    expect(result).toEqual({
      status: 'resolved',
      kind: 'month',
      range: { from: '2026-12-01', to: '2026-12-31' },
      assumptions: [
        {
          key: 'year',
          label: 'Año',
          value: '2026',
          display: '2026',
          editable: true,
          warning: messages.assumptionFuturePeriod,
        },
        {
          key: 'from',
          label: 'Desde',
          value: '2026-12-01',
          display: '01/12/2026',
          editable: true,
        },
        { key: 'to', label: 'Hasta', value: '2026-12-31', display: '31/12/2026', editable: true },
      ],
    });
  });

  it('handles leap-year February', () => {
    const result = resolvePeriod('febrero 2028', { now: NOW, zone: ZONE });
    expect(result.status).toBe('resolved');
    if (result.status === 'resolved') {
      expect(result.range).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    }
  });

  it('resolves relative days, weeks, months, and years deterministically', () => {
    expect(resolvePeriod('este mes', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'month',
      range: { from: '2026-11-01', to: '2026-11-30' },
    });

    expect(resolvePeriod('el mes anterior', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'month',
      range: { from: '2026-10-01', to: '2026-10-31' },
    });

    expect(resolvePeriod('hoy', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'day',
      range: { from: '2026-11-27', to: '2026-11-27' },
    });

    expect(resolvePeriod('ayer', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'day',
      range: { from: '2026-11-26', to: '2026-11-26' },
    });

    expect(resolvePeriod('esta semana', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'week',
      range: { from: '2026-11-23', to: '2026-11-29' },
    });

    expect(resolvePeriod('semana pasada', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'week',
      range: { from: '2026-11-16', to: '2026-11-22' },
    });

    expect(resolvePeriod('este año', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'year',
      range: { from: '2026-01-01', to: '2026-12-31' },
    });

    expect(resolvePeriod('año pasado', { now: NOW, zone: ZONE })).toMatchObject({
      status: 'resolved',
      kind: 'year',
      range: { from: '2025-01-01', to: '2025-12-31' },
    });
  });

  it('resolves day ranges within a month and explicit numeric ranges', () => {
    const partial = resolvePeriod('del 1 al 15 de mayo', { now: NOW, zone: ZONE });
    expect(partial.status).toBe('resolved');
    if (partial.status === 'resolved') {
      expect(partial.range).toEqual({ from: '2026-05-01', to: '2026-05-15' });
      expect(partial.assumptions.some((a) => a.key === 'year' && a.value === '2026')).toBe(true);
    }

    for (const explicit of ['del 01/05/2026 al 15/05/2026', '2026-05-01 al 2026-05-15']) {
      const res = resolvePeriod(explicit, { now: NOW, zone: ZONE });
      expect(res.status).toBe('resolved');
      if (res.status === 'resolved') {
        expect(res.kind).toBe('explicit_range');
        expect(res.range).toEqual({ from: '2026-05-01', to: '2026-05-15' });
        expect(res.assumptions.some((a) => a.key === 'year')).toBe(false);
      }
    }
  });

  it('returns unrecognized for invalid dates, inverted ranges, or unknown text', () => {
    expect(resolvePeriod('del 1 al 31 de febrero', { now: NOW, zone: ZONE })).toEqual({
      status: 'unrecognized',
    });
    expect(resolvePeriod('del 15 al 1 de mayo', { now: NOW, zone: ZONE })).toEqual({
      status: 'unrecognized',
    });
    expect(resolvePeriod('pronto', { now: NOW, zone: ZONE })).toEqual({
      status: 'unrecognized',
    });
  });
});
