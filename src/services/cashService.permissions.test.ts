import { createRequire } from 'node:module';
﻿import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDoc, setDoc, writeBatch, increment, serverTimestamp } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
const session = vi.hoisted(() => ({ db: undefined as unknown, uid: 'staff-a' }));
const transfers = vi.hoisted(() => ({ request: vi.fn(async (_payload: unknown) => ({})), expense: vi.fn(async (_payload: unknown) => ({})) }));
vi.mock('../firebase', () => ({ get db() { return session.db; }, auth: { get currentUser() { return { uid: session.uid }; } } }));
vi.mock('./cashTransferService', () => ({ transferRequest: transfers.request, expenseRequest: transfers.expense }));
import { createExpense, updateExpense, deleteExpense, createTransfer, getShopCash, createCashAdjustment } from './cashService';

const address = process.env.FIRESTORE_EMULATOR_HOST;
(address ? describe : describe.skip)('Cashapp actual Staff operations against shared CISapp rules', () => {
 let env: RulesTestEnvironment;
 beforeAll(async () => {
  if (!address || !/^127[.]0[.]0[.]1:[0-9]+$/.test(address) || !process.env.CISAPP_RULES_PATH) throw Error('Loopback emulator and CISAPP_RULES_PATH required');
  if(!process.env.CISAPP_FUNCTIONS_PATH)throw Error('CISAPP_FUNCTIONS_PATH required');
  const require=createRequire(process.env.CISAPP_FUNCTIONS_PATH+'/package.json');
  const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
  const backend=require(process.env.CISAPP_FUNCTIONS_PATH+'/lib/functions/src/cashTransfers.js');
  const adminDb=getFirestore(initializeApp({projectId:'demo-cashapp-permissions'},'cashapp-services'));
  transfers.expense.mockImplementation(payload=>backend.executeCashExpense(session.uid,payload,adminDb));
  transfers.request.mockImplementation(payload=>backend.executeCashTransfer(session.uid,payload,adminDb));
  const [host, port] = address.split(':');
  env = await initializeTestEnvironment({ projectId:'demo-cashapp-permissions', firestore:{host,port:Number(port),rules:readFileSync(process.env.CISAPP_RULES_PATH,'utf8')} });
 },60000);
 beforeEach(async () => {
  await env.clearFirestore(); session.uid='staff-a'; transfers.request.mockClear();
  await env.withSecurityRulesDisabled(async c => {
   const db=c.firestore();
   for (const [uid,role,shopId,active] of [['staff-a','Staff','SHOP_A',true],['staff-s','Staff','SHOP_S',true],['admin','Admin','SHOP_A',true],['inactive','Staff','SHOP_A',false],['customer','customer','SHOP_A',true]] as const)
    await setDoc(doc(db,'users',uid),{uid,role,shopId,active});
   for(const shopId of ['SHOP_A','SHOP_S']) {
    await setDoc(doc(db,'cashAdjustments','prior-'+shopId),{shopId,amount:0.2,direction:'add',reason:'Prior rounding',createdBy:'admin',createdAt:Timestamp.now()});
    await setDoc(doc(db,'shopCash',shopId),{shopId,availableBalance:1000,totalCollections:1000,totalExpenses:0,totalTransferredIn:0,totalTransferredOut:0,openingBalance:0,initializedAt:Timestamp.now(),initializedBy:'admin',roundingDelta:0.2,roundingAuditId:'prior-'+shopId,updatedAt:new Date().toISOString()});
   }
  });
  session.db=env.authenticatedContext(session.uid).firestore();
 });
 afterAll(async()=>{await env?.cleanup();});
 afterEach(()=>vi.clearAllMocks());
 const database=()=>session.db as import('firebase/firestore').Firestore;
 const expense=(category='other')=>({id:'expense',shopId:'SHOP_A' as const,amount:10,category:category as 'other',description:'Fictional outflow',createdBy:session.uid});
 it('reproduces the old client denial when a receipt left rounding metadata',async()=>{
  const db=database(),batch=writeBatch(db);
  batch.set(doc(db,'cashExpenses','legacy'),{shopId:'SHOP_A',amount:10,category:'other',description:'Legacy write',createdAt:serverTimestamp(),createdBy:'staff-a'});
  batch.update(doc(db,'shopCash','SHOP_A'),{availableBalance:increment(-10),totalExpenses:increment(10),lastCashOperationId:'legacy',lastCashOperationType:'expense',updatedAt:new Date().toISOString()});
  await assertFails(batch.commit());
 });
 it.each(['other','purchases','emi','fuel'])('allows Staff to save %s after an audited receipt',async category=>{
  await assertSucceeds(createExpense(expense(category)));
  const result=(await getDoc(doc(database(),'shopCash','SHOP_A'))).data()!;
  expect(result.availableBalance).toBe(990);expect(result.totalExpenses).toBe(10);expect(result.roundingDelta).toBe(0);expect(result.roundingAuditId).toBeNull();
 });
 it('preserves audited legacy balance normalization and allows the following expense',async()=>{
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'shopCash','SHOP_A'),{availableBalance:1000.25,roundingDelta:0,roundingAuditId:null},{merge:true}));
  expect((await getShopCash('SHOP_A'))?.availableBalance).toBe(1000);
  const normalized=(await getDoc(doc(database(),'shopCash','SHOP_A'))).data()!;expect(normalized.availableBalance).toBe(1000);expect(normalized.roundingDelta).toBe(-0.25);expect((await getDoc(doc(database(),'cashAdjustments',normalized.roundingAuditId))).data()?.amount).toBe(0.25);
  await assertSucceeds(createExpense(expense()));
  const after=(await getDoc(doc(database(),'shopCash','SHOP_A'))).data()!;
  expect(after.availableBalance).toBe(990);expect(after.roundingDelta).toBe(0);expect(after.roundingAuditId).toBeNull();
 });
 it('edits and deletes an expense with atomic balance reversals',async()=>{
  await createExpense(expense());
  await assertFails(updateExpense({id:'expense',amount:20,category:'other',description:'Forbidden',updatedBy:'staff-a'}));
  session.uid='admin';session.db=env.authenticatedContext('admin').firestore();
  await assertSucceeds(updateExpense({id:'expense',amount:20,category:'other',description:'Corrected',updatedBy:'admin'}));
  expect((await getDoc(doc(database(),'shopCash','SHOP_A'))).data()?.availableBalance).toBe(980);
  await assertSucceeds(deleteExpense('expense','admin'));
  expect((await getDoc(doc(database(),'shopCash','SHOP_A'))).data()?.availableBalance).toBe(1000);
 });
 it('keeps the other shop private and passes no client actor claims to the transfer endpoint',async()=>{
  await assertFails(getDoc(doc(database(),'shopCash','SHOP_S')));
  await createTransfer({id:'transfer',fromShopId:'SHOP_A',toShopId:'SHOP_S',amount:25,note:'Fictional transfer',createdBy:'forged-client-actor'});
  expect(transfers.request).toHaveBeenCalledWith({action:'create',id:'transfer',fromShopId:'SHOP_A',toShopId:'SHOP_S',amount:25,note:'Fictional transfer'});
 });
 it.each(['inactive','customer'])('denies %s cash mutation',async uid=>{
  session.uid=uid;session.db=env.authenticatedContext(uid).firestore();
  await assertFails(createExpense(expense()));
 });
 it('denies a Staff outflow from the other shop',async()=>{await assertFails(createExpense({...expense(),shopId:'SHOP_S'}));});
 it('allows Admin adjustments after a prior audited receipt',async()=>{
  session.uid='admin';session.db=env.authenticatedContext('admin').firestore();
  await assertSucceeds(createCashAdjustment({id:'adjustment',shopId:'SHOP_A',amount:10,direction:'add',reason:'Fictional correction',createdBy:'admin'}));
  expect((await getDoc(doc(database(),'shopCash','SHOP_A'))).data()?.availableBalance).toBe(1010);
 });
});
