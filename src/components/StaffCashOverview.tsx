import { IndianRupee } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { collection, doc, getDoc, getDocs, onSnapshot, orderBy, limit, query, where, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useCash } from '../context/CashContext';
import { activateStaffBalances, allocateStaffBalance } from '../services/staffCashService';
import { formatWholeMoney as formatMoney, isValidMoneyAmount, parseMoneyInput } from '../utils/cash';
import { WholeRupeeInput } from './WholeRupeeInput';

type Person = { uid: string; name: string; availableBalance: number; active: boolean };
type Allocation = { id: string; staffName: string; amount: number; direction: string; note: string };
export function StaffCashOverview() {
  const { currentShopId, profile } = useAuth();
  const { summary, refreshSummary } = useCash();
  const [pending, setPending] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [staffUid, setStaffUid] = useState('');
  const [direction, setDirection] = useState<'allocate' | 'return' | 'deficit'>('allocate');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const operationId = useRef<string | null>(null);
  const allocationCursor = useRef<QueryDocumentSnapshot | null>(null);
  const allocationShop = useRef(currentShopId);
  const expandedAllocations = useRef(false), loadingAllocations = useRef(false);
  const [moreAllocations, setMoreAllocations] = useState(false), [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!currentShopId || profile?.role !== 'Admin') return;
    let active = true;
    let staff: Person[] = [], accounts: Person[] = [];
    const merge = () => {
      const byUid = new Map(staff.map(person => [person.uid, person]));
      accounts.forEach(account => byUid.set(account.uid, { ...account, active: byUid.get(account.uid)?.active ?? false }));
      const next = [...byUid.values()].sort((a, b) => a.name.localeCompare(b.name));
      if (active) setPeople(next);
    };
    setPending(false); setEnabled(null); setPeople([]); setAllocations([]); setError(''); setNotice('');
    operationId.current = null; allocationShop.current = currentShopId; allocationCursor.current = null; expandedAllocations.current = false; loadingAllocations.current = false; setMoreAllocations(false); setLoadingMore(false);
    void Promise.all([
      getDoc(doc(db, 'staffCashSettings', 'current')),
      getDocs(query(collection(db, 'users'), where('role', '==', 'Staff'), where('shopId', '==', currentShopId))),
    ]).then(([settings, users]) => {
      if (!active) return;
      setEnabled(settings.exists());
      staff = users.docs.map(row => ({ uid: row.id, name: String(row.data().name || row.id), availableBalance: 0, active: row.data().active === true }));
      merge();
    }).catch(() => active && setError('Staff balances could not be loaded.'));
    const stopPending = onSnapshot(query(collection(db, 'staffCashPending'), where('shopId', '==', currentShopId), limit(1)), snapshot => { if (active) setPending(!snapshot.empty); }, () => { if (active) { setPending(true); setError('Cash update status could not be loaded.'); } });
    const stopAccounts = onSnapshot(query(collection(db, 'staffCashAccounts'), where('shopId', '==', currentShopId)), snapshot => {
      accounts = snapshot.docs.map(row => ({ uid: row.data().uid, name: row.data().name, availableBalance: row.data().availableBalance, active: false }));
      merge();
    }, () => active && setError('Staff balances could not be loaded.'));
    const stopAllocations = onSnapshot(query(collection(db, 'staffCashAllocations'), where('shopId', '==', currentShopId), orderBy('createdAt', 'desc'), limit(4)), snapshot => {
      if (!active) return;
      const head = snapshot.docs.slice(0, 3).map(row => ({ id: row.id, ...row.data() } as Allocation));
      if (!expandedAllocations.current) {
        setAllocations(head); allocationCursor.current = snapshot.docs[2] || snapshot.docs[snapshot.docs.length - 1] || null;
        setMoreAllocations(snapshot.size > 3);
      } else {
        setAllocations(previous => [...head, ...previous.filter(row => !head.some(next => next.id === row.id))]);
      }
    }, () => active && setError('Cash allocation history could not be loaded.'));
    return () => { active = false; stopAccounts(); stopAllocations(); stopPending(); };
  }, [currentShopId, profile?.role]);

  useEffect(() => {
    const choices = people.filter(person => direction === 'return' ? person.active || person.availableBalance !== 0 : person.active);
    setStaffUid(value => choices.some(person => person.uid === value) ? value : choices[0]?.uid || '');
  }, [people, direction]);

  if (profile?.role !== 'Admin') return null;
  const unassigned = (summary?.availableBalance ?? 0) - people.reduce((sum, person) => sum + person.availableBalance, 0);
  const visiblePeople = people.filter(person => person.active || person.availableBalance !== 0);
  const loadMoreAllocations = async () => {
    const shopId = currentShopId, cursor = allocationCursor.current;
    if (!shopId || !cursor || loadingAllocations.current) return;
    loadingAllocations.current = true; expandedAllocations.current = true; setLoadingMore(true);
    try {
      const snapshot = await getDocs(query(collection(db, 'staffCashAllocations'), where('shopId', '==', shopId), orderBy('createdAt', 'desc'), startAfter(cursor), limit(6)));
      if (allocationShop.current !== shopId) return;
      const page = snapshot.docs.slice(0, 5);
      setAllocations(previous => [...previous, ...page.filter(row => !previous.some(old => old.id === row.id)).map(row => ({id: row.id, ...row.data()} as Allocation))]);
      allocationCursor.current = page[page.length - 1] || cursor; setMoreAllocations(snapshot.size > 5);
    } catch { if (allocationShop.current === shopId) setError('More allocations could not be loaded. Try again.'); }
    finally { if (allocationShop.current === shopId) { loadingAllocations.current = false; setLoadingMore(false); } }
  };
  const resetId = () => { operationId.current = null; setNotice(''); };
  const activate = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await activateStaffBalances(); setEnabled(true); setNotice('Separate Staff balances enabled. Existing cash remains unassigned.'); }
    catch { setError('Staff balances could not be enabled. Try again.'); }
    finally { setBusy(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || pending || !currentShopId) return;
    const cashAmount = parseMoneyInput(amountText);
    if (!staffUid || !isValidMoneyAmount(cashAmount)) { setError('Select Staff and enter a positive whole rupee amount.'); return; }
    const retryKey = 'cashapp-pending-allocation:' + profile.uid + ':' + currentShopId;
    const fingerprint = JSON.stringify([staffUid, cashAmount, direction, note.trim()]);
    let retryId: string | undefined;
    try { const saved = JSON.parse(sessionStorage.getItem(retryKey) || 'null'); if (saved?.fingerprint === fingerprint && typeof saved.id === 'string') retryId = saved.id; } catch { /* Retry still uses the in-memory operation ID when storage is unavailable. */ }
    if (!retryId) {
      if (direction === 'allocate' && cashAmount > unassigned) { setError('Insufficient unassigned shop cash.'); return; }
      if (direction === 'return' && cashAmount > (people.find(p => p.uid === staffUid)?.availableBalance ?? 0)) { setError('Staff does not have that much cash to return.'); return; }
      if (direction === 'deficit' && (unassigned >= 0 || cashAmount > -unassigned)) { setError('Amount exceeds the negative unassigned balance.'); return; }
    }
    operationId.current = retryId || operationId.current || doc(collection(db, 'staffCashAllocations')).id;
    try { sessionStorage.setItem(retryKey, JSON.stringify({fingerprint, id: operationId.current})); } catch { /* Server-side replay checks remain authoritative. */ }
    setBusy(true); setError(''); setNotice('');
    try {
      await allocateStaffBalance({ id: operationId.current, shopId: currentShopId, staffUid, amount: cashAmount, direction, note: note.trim() });
      try { sessionStorage.removeItem(retryKey); } catch { /* Cleared in-memory state remains safe. */ }
      operationId.current = null; setAmountText(''); setNote('');
      await refreshSummary().catch(() => undefined); setNotice('Cash allocation saved. Shop total is unchanged.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Cash allocation could not be saved. Refresh before retrying.');
    } finally { setBusy(false); }
  };
  return <section className="staff-cash-overview" aria-label="Staff cash balances">
    <h2>Staff balances</h2>
    {error && <div className="notice error" role="alert">{error}</div>}
    {notice && <div className="notice success" role="status">{notice}</div>}
    {enabled === null ? <p>Loading Staff balances...</p> : !enabled ? <>
      <p>Existing records stay unchanged. Current shop cash starts unassigned; new Staff collections and spending will use separate balances.</p>
      <button type="button" className="primary-button" disabled={busy} onClick={() => void activate()}>{busy ? 'Enabling...' : 'Enable separate Staff balances'}</button>
    </> : <>
      <div className="staff-cash-totals">
        <article><span>Shop total</span><strong className={(summary?.availableBalance ?? 0) < 0 ? 'negative' : ''}>{formatMoney(summary?.availableBalance ?? 0)}</strong></article>
        <article><span>Unassigned cash</span><strong className={unassigned < 0 ? 'negative' : ''}>{formatMoney(unassigned)}</strong></article>
      </div>
      <div className="staff-balance-list">
        {visiblePeople.map(person => <article key={person.uid}><div><strong>{person.name}</strong>{!person.active && <small>Inactive / previous assignment</small>}</div><b className={person.availableBalance < 0 ? 'negative' : ''}>{formatMoney(person.availableBalance)}</b></article>)}
        {!visiblePeople.length && <p>No Staff assigned to this shop.</p>}
      </div>
      {pending && <p role="status">Updating Staff balances...</p>}
      <form className="cash-form" onSubmit={event => void submit(event)}>
        <h3>Allocate or return shop cash</h3>
        <label>Staff<select aria-label="Staff" value={staffUid} disabled={busy} onChange={event => { setStaffUid(event.target.value); resetId(); }}>
          <option value="">Select Staff</option>{visiblePeople.filter(person => direction === 'return' || person.active).map(person => <option key={person.uid} value={person.uid}>{person.name}</option>)}
        </select></label>
        <label>Action<select aria-label="Action" value={direction} disabled={busy} onChange={event => { setDirection(event.target.value as typeof direction); resetId(); }}>
          <option value="allocate">Allocate unassigned cash to Staff</option><option value="return">Return Staff cash to shop</option><option value="deficit">Assign negative balance to Staff</option>
        </select></label>
        <label>Amount<span className="money-input"><IndianRupee size={21} /><WholeRupeeInput value={amountText} disabled={busy} onValueChange={value => { setAmountText(value); resetId(); }} /></span></label>
        <label>Note<input required={direction === 'deficit'} value={note} maxLength={160} disabled={busy} onChange={event => { setNote(event.target.value); resetId(); }} /></label>
        <button type="submit" className="primary-button" disabled={busy || pending || !summary?.initializedAt}>{busy ? 'Saving...' : 'Save allocation'}</button>
      </form>
      <h3>Recent allocations</h3>
      <div className="staff-balance-list">{allocations.map(row => <article key={row.id}><div><strong>{row.staffName}</strong><small>{row.direction === 'deficit' ? 'Staff-paid balance assigned' : row.direction === 'allocate' ? 'Allocated by Admin' : 'Returned to shop'}{row.note ? `: ${row.note}` : ''}</small></div><b className={row.direction === 'deficit' ? 'negative' : ''}>{formatMoney(row.direction === 'deficit' ? -row.amount : row.amount)}</b></article>)}</div>
      {moreAllocations && <button className="allocation-load-more" type="button" disabled={loadingMore} onClick={() => void loadMoreAllocations()}>{loadingMore ? 'Loading...' : 'Load 5 more'}</button>}
    </>}
  </section>;
}
