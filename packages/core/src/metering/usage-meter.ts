export interface UsageRecord {
  readonly requestKey: string;
  readonly tenantId: string;
  readonly actionId: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly credits: number;
  readonly at: number;
}

export interface UsageInput {
  readonly tenantId: string;
  readonly actionId: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly requestKey?: string;
}

export interface CreditPolicy {
  creditsFor(usage: { readonly inputTokens: number; readonly outputTokens: number }): number;
}

export const defaultCreditPolicy: CreditPolicy = {
  creditsFor(usage): number {
    const total = usage.inputTokens + usage.outputTokens;
    if (total === 0) {
      return 0;
    }
    return Math.ceil(total / 1000);
  },
};

export interface UsageActionSummary {
  readonly requests: number;
  readonly credits: number;
}

export interface UsageSummary {
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly credits: number;
  readonly byAction: Readonly<Record<string, UsageActionSummary>>;
}

export interface UsageMeterOptions {
  readonly creditPolicy?: CreditPolicy;
  readonly now?: () => number;
  readonly generateKey?: () => string;
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative integer`);
  }
}

export class UsageMeter {
  private readonly records: UsageRecord[] = [];
  private readonly creditPolicy: CreditPolicy;
  private readonly now: () => number;
  private readonly generateKey: () => string;

  constructor(options?: UsageMeterOptions) {
    this.creditPolicy = options?.creditPolicy ?? defaultCreditPolicy;
    this.now = options?.now ?? ((): number => Date.now());
    this.generateKey = options?.generateKey ?? ((): string => globalThis.crypto.randomUUID());
  }

  record(input: UsageInput): UsageRecord {
    const tenantId = input.tenantId.trim();
    if (tenantId.length === 0) {
      throw new RangeError('tenantId must be a non-empty string');
    }
    assertNonNegativeInteger(input.inputTokens, 'inputTokens');
    assertNonNegativeInteger(input.outputTokens, 'outputTokens');

    const requestKey =
      input.requestKey !== undefined && input.requestKey.trim().length > 0
        ? input.requestKey
        : this.generateKey();

    const credits = this.creditPolicy.creditsFor({
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
    });

    const entry: UsageRecord = Object.freeze({
      requestKey,
      tenantId,
      actionId: input.actionId,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      credits,
      at: this.now(),
    });

    this.records.push(entry);
    return entry;
  }

  list(): readonly UsageRecord[] {
    return [...this.records];
  }

  summary(tenantId?: string): UsageSummary {
    const filtered =
      tenantId === undefined
        ? this.records
        : this.records.filter((record) => record.tenantId === tenantId);

    let inputTokens = 0;
    let outputTokens = 0;
    let credits = 0;
    const byAction: Record<string, { requests: number; credits: number }> = {};

    for (const record of filtered) {
      inputTokens += record.inputTokens;
      outputTokens += record.outputTokens;
      credits += record.credits;

      const key = record.actionId ?? 'unknown';
      const existing = byAction[key];
      if (existing === undefined) {
        byAction[key] = { requests: 1, credits: record.credits };
      } else {
        existing.requests += 1;
        existing.credits += record.credits;
      }
    }

    return {
      requests: filtered.length,
      inputTokens,
      outputTokens,
      credits,
      byAction,
    };
  }

  reset(): void {
    this.records.length = 0;
  }
}
