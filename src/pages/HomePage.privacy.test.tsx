import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const session = vi.hoisted(() => ({ role: 'Staff' as 'Staff' | 'Admin', login: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({
  profile: { role: session.role }, currentShopId: 'SHOP_A', firebaseUser: { uid: 'staff-a' }, login: session.login
}) }));
vi.mock('../context/CashContext', () => ({ useCash: () => ({
  summary: { availableBalance: -200, totalCollections: 1234, totalExpenses: 567, totalTransferredIn: 890,
    totalTransferredOut: 123, initializedAt: '2026-12-01T00:00:00Z', updatedAt: null },
  summaryLoading: false, summaryError: '', refreshSummary: vi.fn(), applyInitializationLocally: vi.fn()
}) }));
vi.mock('../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }));
vi.mock('../services/cashService', () => ({ getFriendlyCashError: vi.fn(), initializeShopCash: vi.fn() }));
vi.mock('../components/StaffCashOverview', () => ({ StaffCashOverview: () => <div>Admin staff overview</div> }));
import { HomePage } from './HomePage';
import { LoginPage } from './LoginPage';

beforeEach(() => { session.role = 'Staff'; });
describe('Staff financial privacy', () => {
  it('keeps personal balance and action buttons while removing all four sensitive tiles', () => {
    const html = renderToStaticMarkup(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(html).toContain('MY STAFF BALANCE');
    expect(html).toContain('balance-value negative');
    for (const action of ['Add Expense', 'Transfer Money', 'Purchases', 'EMI']) expect(html).toContain(action);
    expect(html).not.toContain('aria-label="Cash totals"');
    for (const label of ['Collections', 'Transferred In', 'Transferred Out', 'Admin staff overview']) expect(html).not.toContain(label);
    expect(html).not.toContain('<span>Expenses</span>');
  });
  it('retains the Admin balance without duplicated staff balances or monthly tiles', () => {
    session.role = 'Admin';
    const html = renderToStaticMarkup(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(html).not.toContain('Admin staff overview');
    expect(html).not.toContain('Current month');
    expect(html).not.toContain('aria-label="Cash totals"');
    for (const label of ['Collections', 'Transferred In', 'Transferred Out']) expect(html).not.toContain(label);
    expect(html).not.toContain('<span>Expenses</span>');
    expect(html).not.toContain('1,234');
    for (const label of ['SHOP TOTAL BALANCE']) expect(html).toContain(label);
  });
  it('renders login with empty credentials and no demo access content', () => {
    const html = renderToStaticMarkup(<LoginPage />);
    expect(html).toMatch(/name="email"[^>]*value=""/);
    expect(html).toMatch(/name="password"[^>]*value=""/);
    expect(html.toLowerCase()).not.toContain('demo');
    const source = readFileSync(new URL('./LoginPage.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/@cash\.local|DevCash|demo.?login/i);
  });
});
