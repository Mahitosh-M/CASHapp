import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('./cashTransferService', () => ({ expenseRequest: vi.fn(), transferRequest: vi.fn(), staffCashRequest: vi.fn() }));
import { getFriendlyCashError } from './cashService';

afterEach(() => vi.restoreAllMocks());
it.each(['expense', 'purchase', 'emi', 'transfer'] as const)('explains a backend outage for %s without claiming no money moved', action => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const code of ['functions/internal', 'functions/unknown', 'functions/resource-exhausted']) {
    const message = getFriendlyCashError({ code }, action);
    expect(message).toContain('Admin');
    expect(message).toContain('History before retrying');
    expect(message).not.toContain('No amount was moved');
  }
});
