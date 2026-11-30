import { DateTime } from 'luxon';
import { messages } from '../../i18n/es.js';
import { normalizeText } from '../shared/text.js';

export interface DateRange {
  readonly from: string;
  readonly to: string;
}

export type PeriodKind = 'explicit_range' | 'day' | 'week' | 'month' | 'year';

export interface Assumption {
  readonly key: 'year' | 'from' | 'to';
  readonly label: string;
  readonly value: string;
  readonly display: string;
  readonly editable: true;
  readonly warning?: string;
}

export type PeriodResolution =
  | {
      readonly status: 'resolved';
      readonly kind: PeriodKind;
      readonly range: DateRange;
      readonly assumptions: readonly Assumption[];
    }
  | { readonly status: 'unrecognized' };

export interface ResolvePeriodOptions {
  readonly now: Date;
  readonly zone?: string;
}

const DEFAULT_ZONE = 'America/El_Salvador';

const MONTH_MAP: Readonly<Record<string, number>> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

const MONTH_PATTERN =
  'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';

const NUMERIC_DMY_RANGE_RE =
  /(?:\bdel\s+)?(\d{1,2})\s+(\d{1,2})\s+(\d{4})\s+al\s+(\d{1,2})\s+(\d{1,2})\s+(\d{4})\b/;

const NUMERIC_YMD_RANGE_RE =
  /\b(\d{4})\s+(\d{1,2})\s+(\d{1,2})\s+al\s+(\d{4})\s+(\d{1,2})\s+(\d{1,2})\b/;

const DAY_RANGE_IN_MONTH_RE = new RegExp(
  `\\bdel\\s+(\\d{1,2})\\s+al\\s+(\\d{1,2})\\s+de\\s+(${MONTH_PATTERN})(?:\\s+(?:de|del)?\\s*(\\d{4}))?\\b`,
);

const MONTH_RE = new RegExp(
  `\\b(${MONTH_PATTERN})(?:\\s+(?:de|del)?\\s*(\\d{4}))?\\b`,
);

interface RawPeriodMatch {
  readonly kind: PeriodKind;
  readonly from: DateTime;
  readonly to: DateTime;
  readonly yearInferred: boolean;
}

function toIsoDate(dt: DateTime): string | null {
  if (!dt.isValid) {
    return null;
  }
  return dt.toISODate();
}

function makeRange(
  kind: PeriodKind,
  from: DateTime,
  to: DateTime,
  yearInferred: boolean,
): RawPeriodMatch | null {
  if (!from.isValid || !to.isValid) {
    return null;
  }
  if (from.toMillis() > to.toMillis()) {
    return null;
  }
  return { kind, from, to, yearInferred };
}

function matchExplicitNumeric(normalized: string, zone: string): RawPeriodMatch | null {
  const dmy = NUMERIC_DMY_RANGE_RE.exec(normalized);
  if (dmy !== null) {
    const [, d1, m1, y1, d2, m2, y2] = dmy;
    if (
      d1 !== undefined &&
      m1 !== undefined &&
      y1 !== undefined &&
      d2 !== undefined &&
      m2 !== undefined &&
      y2 !== undefined
    ) {
      const from = DateTime.fromObject(
        { year: Number(y1), month: Number(m1), day: Number(d1) },
        { zone },
      );
      const to = DateTime.fromObject(
        { year: Number(y2), month: Number(m2), day: Number(d2) },
        { zone },
      );
      return makeRange('explicit_range', from, to, false);
    }
  }

  const ymd = NUMERIC_YMD_RANGE_RE.exec(normalized);
  if (ymd !== null) {
    const [, y1, m1, d1, y2, m2, d2] = ymd;
    if (
      y1 !== undefined &&
      m1 !== undefined &&
      d1 !== undefined &&
      y2 !== undefined &&
      m2 !== undefined &&
      d2 !== undefined
    ) {
      const from = DateTime.fromObject(
        { year: Number(y1), month: Number(m1), day: Number(d1) },
        { zone },
      );
      const to = DateTime.fromObject(
        { year: Number(y2), month: Number(m2), day: Number(d2) },
        { zone },
      );
      return makeRange('explicit_range', from, to, false);
    }
  }

  return null;
}

function matchDayRangeInMonth(
  normalized: string,
  today: DateTime,
  zone: string,
): RawPeriodMatch | null {
  const match = DAY_RANGE_IN_MONTH_RE.exec(normalized);
  if (match === null) {
    return null;
  }
  const [, d1, d2, monthName, yearText] = match;
  if (d1 === undefined || d2 === undefined || monthName === undefined) {
    return null;
  }
  const month = MONTH_MAP[monthName];
  if (month === undefined) {
    return null;
  }
  const yearInferred = yearText === undefined;
  const year = yearText !== undefined ? Number(yearText) : today.year;
  const from = DateTime.fromObject({ year, month, day: Number(d1) }, { zone });
  const to = DateTime.fromObject({ year, month, day: Number(d2) }, { zone });
  return makeRange('explicit_range', from, to, yearInferred);
}

function matchRelative(normalized: string, today: DateTime): RawPeriodMatch | null {
  if (/\bhoy\b/.test(normalized)) {
    return makeRange('day', today, today, false);
  }
  if (/\bayer\b/.test(normalized)) {
    const yesterday = today.minus({ days: 1 });
    return makeRange('day', yesterday, yesterday, false);
  }
  if (/\besta\s+semana\b/.test(normalized)) {
    return makeRange('week', today.startOf('week'), today.endOf('week'), false);
  }
  if (/\b(?:la\s+)?semana\s+(?:pasada|anterior)\b/.test(normalized)) {
    const lastWeek = today.minus({ weeks: 1 });
    return makeRange('week', lastWeek.startOf('week'), lastWeek.endOf('week'), false);
  }
  if (/\beste\s+mes\b/.test(normalized)) {
    return makeRange('month', today.startOf('month'), today.endOf('month'), false);
  }
  if (/\b(?:el\s+)?mes\s+(?:pasado|anterior)\b/.test(normalized)) {
    const lastMonth = today.minus({ months: 1 });
    return makeRange('month', lastMonth.startOf('month'), lastMonth.endOf('month'), false);
  }
  if (/\beste\s+ano\b/.test(normalized)) {
    return makeRange('year', today.startOf('year'), today.endOf('year'), false);
  }
  if (/\b(?:el\s+)?ano\s+(?:pasado|anterior)\b/.test(normalized)) {
    const lastYear = today.minus({ years: 1 });
    return makeRange('year', lastYear.startOf('year'), lastYear.endOf('year'), false);
  }
  return null;
}

function matchMonth(normalized: string, today: DateTime, zone: string): RawPeriodMatch | null {
  const match = MONTH_RE.exec(normalized);
  if (match === null) {
    return null;
  }
  const [, monthName, yearText] = match;
  if (monthName === undefined) {
    return null;
  }
  const month = MONTH_MAP[monthName];
  if (month === undefined) {
    return null;
  }
  const yearInferred = yearText === undefined;
  const year = yearText !== undefined ? Number(yearText) : today.year;
  const from = DateTime.fromObject({ year, month, day: 1 }, { zone });
  const to = from.endOf('month');
  return makeRange('month', from, to, yearInferred);
}

function buildAssumptions(match: RawPeriodMatch, today: DateTime): readonly Assumption[] | null {
  const fromIso = toIsoDate(match.from);
  const toIso = toIsoDate(match.to);
  const todayIso = toIsoDate(today);
  if (fromIso === null || toIso === null || todayIso === null) {
    return null;
  }

  const isFuture = fromIso > todayIso;
  const assumptions: Assumption[] = [];

  if (match.yearInferred) {
    const yearValue = String(match.from.year);
    assumptions.push(
      isFuture
        ? {
            key: 'year',
            label: messages.assumptionYear,
            value: yearValue,
            display: yearValue,
            editable: true,
            warning: messages.assumptionFuturePeriod,
          }
        : {
            key: 'year',
            label: messages.assumptionYear,
            value: yearValue,
            display: yearValue,
            editable: true,
          },
    );
  }

  assumptions.push(
    !match.yearInferred && isFuture
      ? {
          key: 'from',
          label: messages.assumptionFrom,
          value: fromIso,
          display: match.from.toFormat('dd/MM/yyyy'),
          editable: true,
          warning: messages.assumptionFuturePeriod,
        }
      : {
          key: 'from',
          label: messages.assumptionFrom,
          value: fromIso,
          display: match.from.toFormat('dd/MM/yyyy'),
          editable: true,
        },
  );

  assumptions.push({
    key: 'to',
    label: messages.assumptionTo,
    value: toIso,
    display: match.to.toFormat('dd/MM/yyyy'),
    editable: true,
  });

  return assumptions;
}

export function resolvePeriod(text: string, options: ResolvePeriodOptions): PeriodResolution {
  const zone = options.zone ?? DEFAULT_ZONE;
  const nowDt = DateTime.fromJSDate(options.now, { zone });
  if (!nowDt.isValid) {
    return { status: 'unrecognized' };
  }

  const today = nowDt.startOf('day');
  const normalized = normalizeText(text);
  if (normalized.length === 0) {
    return { status: 'unrecognized' };
  }

  // Note: when an invalid numeric/day range is written (e.g. "del 1 al 31 de febrero"),
  // do not fall through to the bare month matcher so we never silently invent an unintended range.
  const matched =
    NUMERIC_DMY_RANGE_RE.test(normalized) || NUMERIC_YMD_RANGE_RE.test(normalized)
      ? matchExplicitNumeric(normalized, zone)
      : DAY_RANGE_IN_MONTH_RE.test(normalized)
        ? matchDayRangeInMonth(normalized, today, zone)
        : matchRelative(normalized, today) ?? matchMonth(normalized, today, zone);

  if (matched === null) {
    return { status: 'unrecognized' };
  }

  const fromIso = toIsoDate(matched.from);
  const toIso = toIsoDate(matched.to);
  const assumptions = buildAssumptions(matched, today);
  if (fromIso === null || toIso === null || assumptions === null) {
    return { status: 'unrecognized' };
  }

  return {
    status: 'resolved',
    kind: matched.kind,
    range: { from: fromIso, to: toIso },
    assumptions,
  };
}
