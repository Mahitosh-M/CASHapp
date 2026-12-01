import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { getPersonalCashSummary, staffCashAccountId } from '../services/staffCashService';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { getFriendlyCashError, getShopCash } from '../services/cashService';
import type { CashAdjustmentDirection, ShopCashSummary } from '../types';


const SUMMARY_RESUME_COOLDOWN_MS = 30_000;

interface CashContextValue {
  summary: ShopCashSummary | null;
  summaryLoading: boolean;
  summaryError: string;
  refreshSummary: () => Promise<void>;
  applyInitializationLocally: (openingBalance: number, initializedBy: string) => void;
  applyExpenseLocally: (amount: number) => void;
  applyExpenseEditLocally: (previousAmount: number, nextAmount: number) => void;
  applyExpenseDeletionLocally: (amount: number) => void;
  applyTransferLocally: (amount: number) => void;
  applyTransferEditLocally: (amountDifference: number) => void;
  applyTransferDeletionLocally: (amount: number) => void;
  applyAdjustmentLocally: (amount: number, direction: CashAdjustmentDirection) => void;
}

const CashContext = createContext<CashContextValue | undefined>(undefined);

export const CashProvider = ({ children }: { children: ReactNode }) => {
  const { currentShopId, firebaseUser, profile } = useAuth();
  const [summary, setSummary] = useState<ShopCashSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const summaryRequestId = useRef(0);
  const lastSummaryReadAt = useRef(0);

  const refreshSummary = useCallback(async () => {
    if (!currentShopId) return;
    lastSummaryReadAt.current = Date.now();
    const activeRequest = ++summaryRequestId.current;
    setSummaryLoading(true);
    setSummaryError('');

    try {
      const shop = await getShopCash(currentShopId);
      const nextSummary = profile?.role === 'Staff' && firebaseUser ? await getPersonalCashSummary(shop, firebaseUser.uid) : shop;
      if (activeRequest !== summaryRequestId.current) return;
      setSummary(nextSummary);
    } catch (error) {
      if (activeRequest !== summaryRequestId.current) return;
      setSummary(null);
      setSummaryError(getFriendlyCashError(error, 'load'));
    } finally {
      if (activeRequest === summaryRequestId.current) setSummaryLoading(false);
    }
  }, [currentShopId, firebaseUser, profile?.role]);

  useEffect(() => {
    ++summaryRequestId.current;
    setSummary(null);
    setSummaryError('');

    if (!currentShopId || !firebaseUser) {
      setSummaryLoading(false);
      return;
    }
    void refreshSummary();
  }, [currentShopId, firebaseUser, refreshSummary]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (
        document.visibilityState !== 'visible'
        || !currentShopId
        || !firebaseUser
        || Date.now() - lastSummaryReadAt.current < SUMMARY_RESUME_COOLDOWN_MS
      ) return;

      void refreshSummary();
    };

    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [currentShopId, firebaseUser, refreshSummary]);

  useEffect(() => {
    if (!currentShopId || !firebaseUser || !profile) return;
    const ref = profile.role === 'Staff'
      ? doc(db, 'staffCashAccounts', staffCashAccountId(currentShopId, firebaseUser.uid))
      : doc(db, 'shopCash', currentShopId);
    let first = true;
    return onSnapshot(ref, () => {
      if (first) { first = false; return; }
      void refreshSummary();
    }, () => setSummaryError('Balance updates could not be loaded. Refresh to retry.'));
  }, [currentShopId, firebaseUser, profile?.role, refreshSummary]);

  useEffect(() => {
    if (profile?.role !== 'Staff' || !currentShopId || !firebaseUser) return;
    let first = true;
    return onSnapshot(doc(db, 'staffCashSettings', 'current'), () => {
      if (first) { first = false; return; }
      void refreshSummary();
    }, () => setSummaryError('Staff balance settings could not be loaded.'));
  }, [currentShopId, firebaseUser, profile?.role, refreshSummary]);

  // Read confirmed server balances after a mutation. A live snapshot may have
  // already observed the write, so applying the delta again would double-count.
  const applyExpenseLocally = (_amount: number) => { void refreshSummary(); };
  const applyExpenseEditLocally = (_before: number, _after: number) => { void refreshSummary(); };
  const applyExpenseDeletionLocally = (_amount: number) => { void refreshSummary(); };
  const applyInitializationLocally = (_amount: number, _uid: string) => { void refreshSummary(); };
  const applyTransferLocally = (_amount: number) => { void refreshSummary(); };
  const applyTransferEditLocally = (_amount: number) => { void refreshSummary(); };
  const applyTransferDeletionLocally = (_amount: number) => { void refreshSummary(); };
  const applyAdjustmentLocally = (_amount: number, _direction: CashAdjustmentDirection) => { void refreshSummary(); };

  const value = useMemo<CashContextValue>(() => ({
    summary,
    summaryLoading,
    summaryError,
    refreshSummary,
    applyInitializationLocally,
    applyExpenseLocally,
    applyExpenseEditLocally,
    applyExpenseDeletionLocally,
    applyTransferLocally,
    applyTransferEditLocally,
    applyTransferDeletionLocally,
    applyAdjustmentLocally,
  }), [currentShopId, refreshSummary, summary, summaryError, summaryLoading]);

  return <CashContext.Provider value={value}>{children}</CashContext.Provider>;
};

export const useCash = () => {
  const context = useContext(CashContext);
  if (!context) throw new Error('useCash must be used inside CashProvider.');
  return context;
};
