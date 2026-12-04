import { useEffect, useState } from 'react';
import { getMonthlyCashExpenses } from '../services/monthlyCashExpenses';
import { expenseTotalsForRange, type ExpenseCloseReport, type ExpenseShop } from '../utils/cashExpenseSummary';
import { formatWholeMoney as formatMoney } from '../utils/cash';
import { MoneyFlowMap, ShopCloseMap } from './MonthEndVisuals';
export function MonthlyExpenseReport({ months }: { months: string[] }) {
  const [report, setReport] = useState<ExpenseCloseReport>({ rows: [], pendingMonths: [] });
  const [loaded, setLoaded] = useState(''), [error, setError] = useState(''), [reload, setReload] = useState(0), [selected, setSelected] = useState('all');
  const [scope, setScope] = useState<ExpenseShop | 'overall'>('overall');
  const key = JSON.stringify(months);
  useEffect(() => { let active = true; setLoaded(''); setError(''); setSelected('all');
    getMonthlyCashExpenses(JSON.parse(key)).then(data => { if (active) { setReport(data); setLoaded(key); } }).catch(e => active && setError(e instanceof Error ? e.message : 'Close unavailable.'));
    return () => { active = false; };
  }, [key, reload]);
  const rows = report.rows.filter(row => selected === 'all' || row.month === selected);
  const from = months[0] + '-01', to = months[months.length - 1] + '-31';
  const totals = expenseTotalsForRange(rows, from, to, scope);
  const max = Math.max(1, ...report.rows.map(row => expenseTotalsForRange([row], from, to, scope).total));
  return <section className="month-end-report" aria-labelledby="monthly-expense-title">
    <header className="close-heading"><div><div className="close-kicker">Monthly close</div><h2 id="monthly-expense-title">Month-end expenses</h2><small>Link to CISapp · 1st, 12:10 AM IST</small></div><button className="close-reload" aria-label="Reload saved close" onClick={() => setReload(n => n + 1)}>↻ Reload</button></header>
    <ShopCloseMap scope={scope} onChange={setScope} />
    {error ? <p role="alert">Close unavailable: {error}</p> : loaded !== key ? <p role="status">Loading saved closes…</p> : <>
      <span className="close-status">{report.rows.length} available · {report.pendingMonths.length} not closed</span>
      {report.pendingMonths.length > 0 && <div className="close-pending"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="14" width="44" height="40" rx="7"/><path d="M10 26h44M21 8v12M43 8v12M23 39l6 6 13-14"/></svg><div><strong>Month-end close pending</strong><div>{report.pendingMonths.join(' · ')}</div></div></div>}
      <div className="close-months" role="group" aria-label="Closed month"><button aria-pressed={selected === 'all'} onClick={() => setSelected('all')}>All available</button>{report.rows.map(row => <button key={row.month} aria-pressed={selected === row.month} onClick={() => setSelected(row.month)}>{row.month}</button>)}</div>
      {rows.length > 0 && <><MoneyFlowMap totals={totals} format={formatMoney} /><div className="close-metrics">{(['SHOP_A','SHOP_S','overall'] as const).map(id => { const value = expenseTotalsForRange(rows, from, to, id); return <div key={id}><small>{id === 'SHOP_A' ? 'ASHOKA' : id === 'SHOP_S' ? 'SMPA' : 'Combined'} · expenses + EMI</small><strong>{formatMoney(value.operating + value.emi)}</strong></div>; })}</div>
      <div className="close-trend" role="group" aria-label="Monthly spending map">{report.rows.map(row => <button key={row.month} aria-pressed={selected === row.month} aria-label={'Show ' + row.month} onClick={() => setSelected(row.month)}><i style={{height: Math.max(3, expenseTotalsForRange([row],from,to,scope).total / max * 100) + '%'}}/><span>{row.month.slice(5)}</span></button>)}</div></>}
      <div className="close-table"><table><thead><tr>{['Month','ASHOKA expenses','ASHOKA EMI','SMPA expenses','SMPA EMI','Combined expenses','Combined EMI','Expenses + EMI','Purchases','Cash outflow','Close'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{months.map(month => { const row = report.rows.find(r => r.month === month); if (!row) return <tr key={month}><th>{month}</th><td colSpan={10}>Not closed</td></tr>; const a = expenseTotalsForRange([row],from,to,'SHOP_A'),s = expenseTotalsForRange([row],from,to,'SHOP_S'),all = expenseTotalsForRange([row],from,to); return <tr key={month}><th>{month}</th>{[a.operating,a.emi,s.operating,s.emi,all.operating,all.emi,all.operating+all.emi,all.purchases,all.total].map((value,i)=><td key={i}>{formatMoney(value)}</td>)}<td>{row.basis === 'legacy-snapshot' ? 'Earlier snapshot' : 'Month-end'}</td></tr>; })}</tbody></table></div>
      <footer className="close-foot"><span>Saved monthly snapshots</span><span>Purchases · Expenses · EMI</span></footer>
    </>}
  </section>;
}
