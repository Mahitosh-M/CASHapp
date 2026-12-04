import { collection, doc, getDoc, getDocs, limit, orderBy, query, Timestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import type { CashHistoryCategory, CashHistoryItem, ShopCashSummary, ShopId } from '../types';
import { staffCashRequest } from './cashTransferService';

export const staffCashAccountId = (shopId: ShopId, uid: string) => `${shopId}_${uid}`;
export const staffCashEntriesPath = (shopId: ShopId, uid: string) => `staffCashAccounts/${staffCashAccountId(shopId, uid)}/entries`;
export const activateStaffBalances = () => staffCashRequest('activateStaffCash', {});
export const allocateStaffBalance = (input: { id: string; shopId: ShopId; staffUid: string; amount: number; direction: 'allocate' | 'return' | 'deficit'; note: string }) => staffCashRequest('manageStaffCashAllocation', input);

export async function getPersonalCashSummary(shop: ShopCashSummary | null, uid: string): Promise<ShopCashSummary | null> {
  if (!shop) return null;
  const [settings, account] = await Promise.all([
    getDoc(doc(db, 'staffCashSettings', 'current')),
    getDoc(doc(db, 'staffCashAccounts', staffCashAccountId(shop.shopId, uid))),
  ]);
  if (!settings.exists()) throw Object.assign(new Error('Admin must enable separate Staff balances first.'), { code: 'staff-balances-not-enabled' });
  const data = account.data();
  return { ...shop, availableBalance: data?.availableBalance ?? 0, totalCollections: data?.totalCollections ?? 0,
    totalExpenses: data?.totalExpenses ?? 0, totalTransferredIn: data?.totalTransferredIn ?? 0,
    totalTransferredOut: data?.totalTransferredOut ?? 0, openingBalance: 0, updatedAt: data?.updatedAt ?? null };
}
const toItem = (id: string, row: Record<string, unknown>): CashHistoryItem => ({
  id, kind: row.kind as CashHistoryItem['kind'], amount: Number(row.amount), title: String(row.title || ''),
  detail: String(row.detail || ''), staffName: String(row.staffName || ''),
  expenseCategory: row.expenseCategory as CashHistoryItem['expenseCategory'], createdAt: row.createdAt as Timestamp,
  sourceId: String(row.sourceId || ''), source: String(row.source || ''),
});
export async function getPersonalHistoryMonth(shopId: ShopId, uid: string, start: Date, end: Date, category?: CashHistoryCategory) {
  const rows = await getDocs(query(collection(db, staffCashEntriesPath(shopId, uid)),
    where('createdAt', '>=', Timestamp.fromDate(start)), where('createdAt', '<', Timestamp.fromDate(end)), orderBy('createdAt', 'desc')));
  return rows.docs.filter(row => {
    const data = row.data(), kind = data.sourceKind || data.kind;
    return !category || category === 'collections' && kind === 'collection'
      || category === 'expenses' && kind === 'expense'
      || category === 'fuel' && kind === 'expense' && data.expenseCategory === 'fuel'
      || category === 'transfers-in' && kind === 'transfer-in'
      || category === 'transfers-out' && kind === 'transfer-out';
  }).map(row => toItem(row.id, row.data()));
}
export async function getPersonalPreviousDates(shopId: ShopId, uid: string, before: Date): Promise<Date[]> {
  const dates: Date[] = [];
  let cutoff = before;
  for (let count = 0; count < 240; count++) {
    const rows = await getDocs(query(collection(db, staffCashEntriesPath(shopId, uid)),
      where('createdAt', '<', Timestamp.fromDate(cutoff)), orderBy('createdAt', 'desc'), limit(1)));
    if (rows.empty) break;
    const date = (rows.docs[0].data().createdAt as Timestamp).toDate();
    dates.push(date);
    cutoff = new Date(date.getFullYear(), date.getMonth(), 1);
  }
  return dates;
}
