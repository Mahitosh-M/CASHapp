import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../firebase';
const functions = getFunctions(app, 'asia-south1');
if (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  const url = new URL(import.meta.env.VITE_FUNCTIONS_EMULATOR_URL || 'http://127.0.0.1:5001');
  connectFunctionsEmulator(functions, url.hostname, Number(url.port));
}
export async function transferRequest<T>(payload: Record<string, unknown>): Promise<T> {
  return (await httpsCallable<Record<string, unknown>, T>(functions, 'manageCashTransfer')(payload)).data;
}

export async function expenseRequest<T>(payload:Record<string,unknown>):Promise<T>{return (await httpsCallable<Record<string,unknown>,T>(functions,'createCashExpense')(payload)).data;}

export async function staffCashRequest<T>(name: 'activateStaffCash' | 'manageStaffCashAllocation' | 'getCashDashboardMonth', payload: Record<string, unknown>): Promise<T> {
  return (await httpsCallable<Record<string, unknown>, T>(functions, name)(payload)).data;
}
