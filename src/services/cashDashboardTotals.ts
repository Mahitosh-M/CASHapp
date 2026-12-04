import {staffCashRequest} from './cashTransferService';
import type {ShopId} from '../types';
export interface CashMonthTotals {month:string;shopId:ShopId;totalCollections:number;totalExpenses:number;totalTransferredIn:number;totalTransferredOut:number}
export const getCurrentMonthCashTotals=(shopId:ShopId)=>staffCashRequest<CashMonthTotals>('getCashDashboardMonth',{shopId});
export function currentCashMonth(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(now);return parts.find(p=>p.type==='year')!.value+'-'+parts.find(p=>p.type==='month')!.value;}
