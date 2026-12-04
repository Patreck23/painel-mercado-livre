import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financeGroups,financeSummary,createMLFinance,renderFinance} from './ml-finance.mjs';
const range={start:'2026-10-01',end:'2026-10-31'},order=(id,more={})=>({id,date:'2026-10-10',status:'paid',currency:'BRL',shipment:'SHIP',pack:'PACK',total:100,items:[{qty:2,fee:10,price:50}],...more});
const memory=()=>{const m=new Map();return {get:k=>structuredClone(m.get(k)),put:(k,v)=>m.set(k,structuredClone(v)),list:p=>[...m].filter(([k])=>k.startsWith(p))};};
test('seller-paid freight is deducted once per shipment, buyer freight never increases the estimated seller result',()=>{
 const rows=financeGroups([order('1'),order('2')],range,()=>({merchant:25,buyer:80}));assert.equal(rows.length,1);assert.equal(rows[0].goods,200);assert.equal(rows[0].fees,40);assert.equal(rows[0].deductions,65);assert.equal(rows[0].estimatedNet,135);assert.equal(financeSummary(rows).estimatedNet,135);
});
test('missing charges, missing totals, other-period shipments and non-BRL orders are not converted into confirmed net proceeds',()=>{
 assert.equal(financeGroups([order('1')],range,()=>null)[0].estimatedNet,null);assert.equal(financeGroups([order('1',{items:[{qty:2,fee:null}]})],range,()=>({merchant:0}))[0].deductions,null);assert.equal(financeGroups([order('1',{total:null})],range,()=>({merchant:0}))[0].estimatedNet,null);
 assert.equal(financeGroups([order('1'),order('2',{date:'2026-09-30'})],range,()=>({merchant:20}))[0].estimatedNet,null);assert.equal(financeGroups([order('1',{status:'cancelled'}),order('2',{currency:'USD'})],range,()=>({merchant:0})).length,0);
 assert.equal(financeGroups([order('1')],range,()=>({merchant:0}))[0].estimatedNet,80);
});
test('cost queue deduplicates shipment reads, uses only the actual seller cost and reuses its persistent cache',async()=>{
 const state=memory();state.put('ml-order:1',order('1'));state.put('ml-order:2',order('2'));let calls=0;const args={state,seller:()=>9,clock:()=>100000000, schedule:()=>{},read:async p=>{calls++;assert.equal(p,'shipments/SHIP/costs');return {receiver:{cost:80},senders:[{user_id:8,cost:99},{user_id:9,cost:25}]};}};let f=createMLFinance(args);f.queue(range);f.queue(range);await f.tick();assert.equal(calls,1);assert.equal(f.view(range).summary.estimatedNet,135);f=createMLFinance(args);f.queue(range);await f.tick();assert.equal(calls,1);
 const html=renderFinance(f.view(range),new URL('https://example/mercado-livre?inicio=2026-10-01&fim=2026-10-31'));assert.ok(html.includes('Tarifas + frete da loja'));assert.ok(html.includes('Valor efetivo estimado'));assert.ok(html.includes('não um repasse confirmado'));assert.ok(html.includes('Frete pago pela loja'));
});

test('automatic conference hydrates only incomplete paid orders and persists progress across restarts',async()=>{
 const state=memory();state.put('ml-order:1',order('1',{items:[{qty:2,fee:null}]}));let calls=[];const f=createMLFinance({state,seller:()=>9,clock:()=>100000000,schedule:()=>{},read:async p=>{calls.push(p);if(p==='orders/1')return {id:1,status:'paid',currency_id:'BRL',date_created:'2026-10-10T12:00:00Z',total_amount:100,shipping:{id:'SHIP'},order_items:[{item:{id:'MLB123456'},quantity:2,unit_price:50,sale_fee:10}]};return {senders:[{user_id:9,cost:25}],receiver:{cost:80}};}});
 f.queue(range);await f.tick();assert.equal(f.view(range).summary.estimatedNet,55);const saved=state.get('ml-order:1');state.put('ml-order:1',{...saved,items:saved.items.map(i=>({...i,fee:null}))});f.queue(range);await f.tick();assert.deepEqual(calls,['orders/1','shipments/SHIP/costs']);assert.equal(f.view(range).summary.estimatedNet,55);
});
