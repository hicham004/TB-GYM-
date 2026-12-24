import { describe, expect, it } from 'vitest';
import { IntentIdempotencyKey } from './training-assignment-state';

describe('training assignment state', () => {
  it('keeps one idempotency key across retries and rotates it for a changed intent', () => {
    let sequence = 0;
    const keys = new IntentIdempotencyKey(() => `key-${++sequence}`);
    const request = { templateVersionId: 'version-1', startDate: '2026-08-21' };

    expect(keys.forPayload(request)).toBe('key-1');
    expect(keys.forPayload({ ...request })).toBe('key-1');
    expect(keys.forPayload({ ...request, startDate: '2026-08-22' })).toBe('key-2');

    keys.complete();
    expect(keys.forPayload(request)).toBe('key-3');
  });
});
