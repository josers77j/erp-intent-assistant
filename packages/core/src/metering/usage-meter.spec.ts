import { describe, expect, it } from 'vitest';
import { UsageMeter, defaultCreditPolicy, type UsageRecord } from './index.js';

describe('UsageMeter', () => {
  it('records numeric metrics using injected clock and key generator', () => {
    let seq = 0;
    const meter = new UsageMeter({
      now: () => 1700000000000,
      generateKey: () => `req-${++seq}`,
    });

    const record = meter.record({
      tenantId: 'tenant-1',
      actionId: 'suppliers.create',
      inputTokens: 450,
      outputTokens: 150,
    });

    expect(record).toEqual({
      requestKey: 'req-1',
      tenantId: 'tenant-1',
      actionId: 'suppliers.create',
      inputTokens: 450,
      outputTokens: 150,
      credits: 1,
      at: 1700000000000,
    });
  });

  it('calculates default credits across boundaries (0 -> 0, 1 -> 1, 1000 -> 1, 1001 -> 2)', () => {
    expect(defaultCreditPolicy.creditsFor({ inputTokens: 0, outputTokens: 0 })).toBe(0);
    expect(defaultCreditPolicy.creditsFor({ inputTokens: 1, outputTokens: 0 })).toBe(1);
    expect(defaultCreditPolicy.creditsFor({ inputTokens: 600, outputTokens: 400 })).toBe(1);
    expect(defaultCreditPolicy.creditsFor({ inputTokens: 600, outputTokens: 401 })).toBe(2);
  });

  it('summarizes totals and groups by action including unknown for null actionId', () => {
    const meter = new UsageMeter({ generateKey: () => 'req-fixed', now: () => 100 });

    meter.record({
      tenantId: 'tenant-a',
      actionId: 'suppliers.create',
      inputTokens: 300,
      outputTokens: 200,
    });
    meter.record({
      tenantId: 'tenant-a',
      actionId: null,
      inputTokens: 1200,
      outputTokens: 300,
    });
    meter.record({
      tenantId: 'tenant-b',
      actionId: 'reports.sales',
      inputTokens: 0,
      outputTokens: 0,
    });

    expect(meter.summary()).toEqual({
      requests: 3,
      inputTokens: 1500,
      outputTokens: 500,
      credits: 3,
      byAction: {
        'suppliers.create': { requests: 1, credits: 1 },
        unknown: { requests: 1, credits: 2 },
        'reports.sales': { requests: 1, credits: 0 },
      },
    });

    expect(meter.summary('tenant-a')).toEqual({
      requests: 2,
      inputTokens: 1500,
      outputTokens: 500,
      credits: 3,
      byAction: {
        'suppliers.create': { requests: 1, credits: 1 },
        unknown: { requests: 1, credits: 2 },
      },
    });
  });

  it('rejects invalid token counts and empty tenantId with RangeError', () => {
    const meter = new UsageMeter();

    expect(() =>
      meter.record({
        tenantId: '   ',
        actionId: null,
        inputTokens: 10,
        outputTokens: 10,
      }),
    ).toThrow(RangeError);

    for (const badToken of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        meter.record({
          tenantId: 'tenant-1',
          actionId: null,
          inputTokens: badToken,
          outputTokens: 0,
        }),
      ).toThrow(RangeError);

      expect(() =>
        meter.record({
          tenantId: 'tenant-1',
          actionId: null,
          inputTokens: 0,
          outputTokens: badToken,
        }),
      ).toThrow(RangeError);
    }
  });

  it('never retains unexpected prompt/content fields and isolates list() copies', () => {
    const meter = new UsageMeter({ generateKey: () => 'req-privacy', now: () => 500 });
    const inputWithExtra = {
      tenantId: 'tenant-1',
      actionId: 'suppliers.create',
      inputTokens: 100,
      outputTokens: 50,
      prompt: 'secreto NIT 932932',
    };

    meter.record(inputWithExtra);
    const snapshot = meter.list();
    expect(JSON.stringify(snapshot)).not.toContain('secreto');
    expect(JSON.stringify(snapshot)).not.toContain('932932');

    const mutableCopy = [...snapshot];
    mutableCopy.pop();
    expect(meter.list()).toHaveLength(1);

    meter.reset();
    expect(meter.list()).toHaveLength(0);
  });

  it('invokes onRecord hook and evaluates FREE_TIER and PAY_AS_YOU_GO quotas', () => {
    const events: UsageRecord[] = [];
    const meter = new UsageMeter({
      now: () => 1000,
      generateKey: () => 'req-hook',
      onRecord: (record) => {
        events.push(record);
      },
    });

    meter.record({
      tenantId: 'tenant-1',
      actionId: 'suppliers.create',
      inputTokens: 1200,
      outputTokens: 300,
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.credits).toBe(2);

    const freeAtHalf = meter.quotaStatus('tenant-1', {
      billingMode: 'FREE_TIER',
      includedCredits: 4,
    });
    expect(freeAtHalf.exceeded).toBe(false);
    expect(freeAtHalf.remainingIncludedCredits).toBe(2);
    expect(freeAtHalf.percentUsed).toBe(50);

    meter.record({
      tenantId: 'tenant-1',
      actionId: 'sales.create',
      inputTokens: 1500,
      outputTokens: 500,
    });
    const freeExceeded = meter.quotaStatus('tenant-1', {
      billingMode: 'FREE_TIER',
      includedCredits: 4,
    });
    expect(freeExceeded.exceeded).toBe(true);
    expect(freeExceeded.percentUsed).toBe(100);

    meter.record({
      tenantId: 'tenant-1',
      actionId: 'reports.sales',
      inputTokens: 800,
      outputTokens: 100,
    });
    const payg = meter.quotaStatus('tenant-1', {
      billingMode: 'PAY_AS_YOU_GO',
      includedCredits: 4,
      overageRateUsd: 0.02,
    });
    expect(payg.exceeded).toBe(false);
    expect(payg.overageCredits).toBe(1);
    expect(payg.estimatedOverageUsd).toBe(0.02);
  });
});
