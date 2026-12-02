import { useEffect, useRef, useState } from 'react';
import { getMonthlyCashExpenses } from '../services/monthlyCashExpenses';
import { expenseTotalsForRange, type MonthlyExpenseSummary } from '../utils/cashExpenseSummary';
import { formatMoney } from '../utils/cash';
export function MonthlyExpenseReport({ months }: { months: string[] }) {
  const [rows, setRows] = useState<MonthlyExpenseSummary[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const forceNext = useRef(false);
  const key = JSON.stringify(months);
  useEffect(() => {
    let active = true; setError(''); setLoadedKey('');
    const force = forceNext.current; forceNext.current = false;
    getMonthlyCashExpenses(JSON.parse(key), force).then(result => { if (active) { setRows(result); setLoadedKey(key); } })
      .catch(e => active && setError(e instanceof Error ? e.message : 'Unable to load monthly expense totals.'));
    return () => { active = false; };
  }, [key, refresh]);
  const cell = { padding: '10px 12px', textAlign: 'right' as const, whiteSpace: 'nowrap' as const, borderBottom: '1px solid var(--role-card-border, #39405b)' };
  return <section className="accounting-section" aria-labelledby="monthly-expense-title">
    <h2 id="monthly-expense-title">Monthly expenses — both shops</h2>
    <p>ASHOKA and SMPA are shown separately, with a combined total. Operating expenses and EMI remain separate. Transfers and Admin cash adjustments are excluded.</p>
    <button type="button" onClick={() => { forceNext.current = true; setRefresh(n => n + 1); }}>Refresh monthly expenses</button>
    {!error && loadedKey === key && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12, margin: '14px 0' }}>{(['SHOP_A', 'SHOP_S', 'overall'] as const).map(scope => {
      const totals = expenseTotalsForRange(rows, months[0] + '-01', months[months.length - 1] + '-31', scope);
      return <div key={scope} style={{ padding: 14, border: '1px solid var(--role-card-border, #39405b)', borderRadius: 12 }}><h3>{scope === 'SHOP_A' ? 'ASHOKA' : scope === 'SHOP_S' ? 'SMPA' : 'Combined'}</h3><strong>{formatMoney(totals.operating + totals.emi)} expenses + EMI</strong><p>Operating: {formatMoney(totals.operating)}<br />EMI: {formatMoney(totals.emi)}<br />Purchases: {formatMoney(totals.purchases)}<br />Total cash outflows: {formatMoney(totals.total)}</p></div>;
    })}</div>}
    {error ? <p role="alert">Expense totals unavailable: {error}</p> : loadedKey !== key ? <p role="status">Loading monthly expenses…</p> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['Month', 'ASHOKA expenses', 'ASHOKA EMI', 'SMPA expenses', 'SMPA EMI', 'Combined expenses', 'Combined EMI', 'Expenses + EMI', 'Purchases', 'Total cash outflows'].map(h => <th key={h} style={cell}>{h}</th>)}</tr></thead><tbody>{rows.map(row => {
      const from = row.month + '-01', to = row.month + '-31';
      const a = expenseTotalsForRange([row], from, to, 'SHOP_A'), s = expenseTotalsForRange([row], from, to, 'SHOP_S'), all = expenseTotalsForRange([row], from, to);
      return <tr key={row.month}><th style={cell}>{row.month}</th>{[a.operating, a.emi, s.operating, s.emi, all.operating, all.emi, all.operating + all.emi, all.purchases, all.total].map((value, i) => <td key={i} style={cell}>{formatMoney(value)}</td>)}</tr>;
    })}</tbody></table></div>}
    <p>Totals update automatically when expenses are added, corrected, moved to another shop/month, or deleted. Earlier months remain available through the month/year selector.</p>
  </section>;
}
