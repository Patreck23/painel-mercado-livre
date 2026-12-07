import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize,period} from './ml-analytics.mjs';
import {aggregate} from '../backend/analytics.mjs';
import {comparisonLink,renderProductComparison} from './product-comparison.mjs';
import {renderML} from './ml-ui.mjs';
import {createBlingCards} from './bling-cards.mjs';
const now=Date.parse('2026-12-07T15:00:00Z'),range=period(new URLSearchParams({inicio:'2026-12-01',fim:'2026-12-02'}),now);
const ml=(id,date,qty,price,status='paid')=>({id,date,currency:'BRL',status,items:[{id:'MLB123456',title:'Produto',qty,price}]});
test('both comparison series use real dates, exclude cancellations and deduplicate multi-line order counts',()=>{
 const rows=[ml('1','2026-12-01',2,25),ml('2','2026-11-29',4,25),ml('2','2026-11-29',1,10),ml('3','2026-11-30',99,100,'cancelled'),ml('4','2026-11-28',99,100)];
 const p=summarize({range},[],rows).products[0];assert.equal(p.revenue,50);assert.equal(p.previous,110);assert.equal(p.previousQty,5);assert.equal(p.previousOrderCount,1);assert.deepEqual(p.previousDaily,{'2026-11-29':110});assert.deepEqual(p.dailyUnits,{'2026-12-01':2});
 const bling=rows.map(o=>({...o,cancelled:o.status==='cancelled',store:'1',items:o.items.map(i=>({...i,key:'id:1',name:'Produto',unit:i.price}))}));const b=aggregate(bling,range).products[0];assert.equal(b.previous,110);assert.equal(b.previousUnits,5);assert.equal(b.previousOrders.size,1);assert.equal(b.previousDaily.get('2026-11-29'),110);assert.equal(b.dailyUnits.get('2026-12-01'),2);
});
test('comparison link names its metric and both exact intervals; graphs provide two aligned series and an accessible daily table',()=>{
 const link=comparisonLink({current:50,previous:100,range,href:'/bling?produto=id%3A1&grupo=Site#comparacao'});assert.ok(link.includes('50% menos em valor vendido'));assert.ok(link.includes('01/12/2026 a 02/12/2026'));assert.ok(link.includes('29/11/2026 a 30/11/2026'));assert.ok(link.includes('&amp;grupo=Site#comparacao'));
 const html=renderProductComparison({range,title:'<script>',current:50,previous:100,currentUnits:2,previousUnits:4,currentOrders:1,previousOrders:2,daily:{'2026-12-01':50},previousDaily:{'2026-11-29':100},dailyUnits:{'2026-12-01':2},previousDailyUnits:{'2026-11-29':4},partial:true});assert.equal((html.match(/<polyline /g)||[]).length,4);assert.ok(html.includes('29/11/2026'));assert.ok(html.includes('30/11/2026'));assert.ok(html.includes('02/12/2026'));assert.ok(html.includes('Comparação provisória'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('Unidades vendidas por dia'));
 assert.ok(comparisonLink({current:10,previous:0,range,href:'/'}).includes('Sem base'));assert.ok(!comparisonLink({current:10,previous:0,range,href:'/'}).includes('Infinity'));
});
test('ML product card opens the focused two-period graph with its selected dates preserved',()=>{
 const product=summarize({range},[{id:'MLB123456',title:'Produto',status:'active'}],[ml('1','2026-12-01',2,25),ml('2','2026-11-29',4,25)]).products[0];const analytics={get:()=>({key:'fixture',job:{range,finished:true,complete:true,ids:[]}}),view:()=>({products:[product],total:50,qty:2,orders:1}),extra:()=>({changes:[]})};
 const args={analytics,user:{id:1,nickname:'Casa'},clock:()=>now},list=renderML({...args,url:new URL('https://example/mercado-livre?inicio=2026-12-01&fim=2026-12-02')}).body;assert.ok(list.includes('produto=MLB123456#comparacao'));const detail=renderML({...args,url:new URL('https://example/mercado-livre?inicio=2026-12-01&fim=2026-12-02&produto=MLB123456')}).body;assert.ok(detail.includes('id="comparacao"'));assert.ok(detail.includes('Comparação dos dois períodos'));assert.ok(detail.includes('29/11/2026 a 30/11/2026'));
});
test('Bling detail shows the same graphs from saved orders without API reads',()=>{
 const docs=new Map(),state={get:k=>docs.get(k),put:(k,v)=>docs.set(k,v),list:p=>[...docs].filter(([k])=>k.startsWith(p))},orders=[{id:'1',date:'2026-12-01',store:'1',items:[{key:'sku:A',name:'Produto',sku:'A',qty:2,unit:25}]},{id:'2',date:'2026-11-29',store:'1',items:[{key:'sku:A',name:'Produto',sku:'A',qty:4,unit:25}]}],analytics={orders:()=>orders,get:()=>({job:{range,finished:true,channels:{mapping:new Map(),complete:false}}})};
 const cards=createBlingCards({state,analytics,clock:()=>now,schedule:()=>{},request:()=>{throw Error('no API reads for charts');}});const html=cards.render(new URL('https://example/bling?inicio=2026-12-01&fim=2026-12-02&produto=sku%3AA')).body;assert.ok(html.includes('id="comparacao"'));assert.ok(html.includes('50% menos em valor vendido'));assert.ok(html.includes('29/11/2026 a 30/11/2026'));
});
