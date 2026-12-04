import {useEffect,useState} from 'react';
import {doc,onSnapshot} from 'firebase/firestore';
import {db} from '../firebase';
import type {ShopId} from '../types';
import {formatWholeMoney as formatMoney} from '../utils/cash';
const fields=['totalCollections','totalExpenses','totalTransferredIn','totalTransferredOut'] as const;
export function CashLifetimeTotals({shopIds}:{shopIds:ShopId[]}){
 const key=shopIds.join(','),[rows,setRows]=useState<Record<string,Record<string,number>>>({}),[loaded,setLoaded]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let active=true;const values:Record<string,Record<string,number>>={};setLoaded('');setError('');
 const stops=key.split(',').map(shop=>onSnapshot(doc(db,'shopCash',shop),snapshot=>{if(!active)return;const data=snapshot.data()||{};values[shop]=Object.fromEntries(fields.map(field=>[field,Number(data[field]||0)]));setRows({...values});if(Object.keys(values).length===key.split(',').length)setLoaded(key);},()=>active&&setError('Lifetime totals could not be loaded.')));
 return()=>{active=false;stops.forEach(stop=>stop());};},[key]);
 return <section className="cash-lifetime-totals" aria-label="All-time recorded totals"><h2>All-time recorded totals</h2>{error?<p role="alert">{error}</p>:<div className="summary-grid">{fields.map((field,index)=><div className="summary-item" key={field}><span>{['Total collections','Total expenses','Transferred in','Transferred out'][index]}</span><strong>{loaded===key?formatMoney(shopIds.reduce((sum,shop)=>sum+(rows[shop]?.[field]||0),0)):'—'}</strong></div>)}</div>}</section>;
}
