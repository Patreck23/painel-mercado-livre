import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCompetitors,listingId} from './competitors.mjs';
import {vault,createApp} from './app.mjs';
const memory=()=>{const m=new Map();return {get:k=>structuredClone(m.get(k)),put:(k,v)=>m.set(k,structuredClone(v)),delete:k=>m.delete(k),list:p=>[...m].filter(([k])=>k.startsWith(p)).map(([k,v])=>[k,structuredClone(v)])};};
const OWN='MLB123456',OTHER='MLB654321',WIN='MLB987654',now=Date.parse('2026-12-04T00:00:00Z');
function fixture(catalog=true){const state=memory();state.put('ml-item:'+OWN,{item:{id:OWN,title:'Produto <original>',catalog,status:'active'}});state.put('ml-user',{user:{id:1,nickname:'CASA'},updated:now});return state;}
const item=(id,price,seller=2)=>({id,title:id===OWN?'Produto original':'Concorrente <script>',price,currency_id:'BRL',seller_id:seller,status:'active',shipping:{free_shipping:true,logistic_type:'fulfillment'},permalink:'https://produto.mercadolivre.com.br/'+id.replace('MLB','MLB-')+'-produto',secure_thumbnail:'https://http2.mlstatic.com/photo.jpg'});
test('listing parser accepts real listing identifiers and rejects arbitrary URLs, product pages and SSRF',()=>{
 assert.equal(listingId('MLB123456'),OWN);assert.equal(listingId('https://produto.mercadolivre.com.br/MLB-123456-produto'),OWN);
 for(const value of ['https://evil.example/MLB-123456','http://produto.mercadolivre.com.br/MLB-123456','https://www.mercadolivre.com.br/p/MLB123456','https://www.mercadolivre.com.br/up/MLBU123456','http://127.0.0.1/MLB-123456'])assert.throws(()=>listingId(value));
});
test('catalog winner and chosen competitors use at most three requests and are cached across restart',async()=>{
 const state=fixture(),crypto=vault('test');let calls=[];const read=async p=>{calls.push(p);if(p.includes('price_to_win'))return {status:'competing',current_price:100,currency_id:'BRL',winner:{item_id:WIN,price:90,currency_id:'BRL'},boosts:[]};const ids=new URLSearchParams(p.split('?')[1]).get('ids').split(',');return ids.map(id=>({code:200,body:item(id,id===OWN?100:90,id===OWN?1:2)}));};
 let c=createCompetitors({state,crypto,read,clock:()=>now});c.save(OWN,OTHER);let r=await c.load(OWN);assert.equal(r.rows.length,2);assert.equal(r.rows[0].difference,-10);assert.equal(calls.length,3);
 c=createCompetitors({state,crypto,read,clock:()=>now+1000});await c.load(OWN);await c.load(OWN,{force:true});assert.equal(calls.length,3);const html=c.render(r,new URL('https://example/mercado-livre?inicio=2026-10-01&fim=2026-10-31&produto='+OWN+'&concorrentes=1'));assert.ok(html.includes('Concorrentes do seu produto'));assert.ok(html.includes('Concorrente &lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('inicio=2026-10-01'));assert.ok(html.includes('API oficial'));
});
test('non-catalog products allow manual comparison without a catalog API request; own listings and foreign prices are not compared',async()=>{
 const state=fixture(false),read=async p=>{assert.ok(!p.includes('price_to_win'));return [{code:200,body:item(OWN,100,1)},{code:200,body:item(OTHER,80,1)},{code:200,body:{...item(WIN,20),currency_id:'USD'}}];},c=createCompetitors({state,read,crypto:vault('test'),clock:()=>now});c.save(OWN,[OTHER,WIN].join('\n'));const r=await c.load(OWN);assert.equal(r.rows[0].self,true);assert.equal(r.rows[0].available,false);assert.equal(r.rows[1].difference,null);assert.throws(()=>c.save(OWN,OWN));assert.throws(()=>c.save(OWN,Array(6).fill(OTHER).join('\n')));
});
test('denied competitor metadata preserves the actual price returned by official catalog evidence and never fabricates sales',async()=>{
 const state=fixture(),c=createCompetitors({state,crypto:vault('test'),clock:()=>now,read:async p=>{if(p.includes('price_to_win'))return {current_price:100,currency_id:'BRL',winner:{item_id:WIN,price:80,currency_id:'BRL'}};throw Error('ml_read_403');}}),r=await c.load(OWN);assert.equal(r.rows[0].price,80);assert.equal(r.rows[0].freeShipping,null);assert.ok(c.render(r,new URL('https://example/mercado-livre')).includes('Vendas, visitas e conversão privadas'));
});
test('a catalog winner equal to own listing is never presented as a competitor',async()=>{
 const state=fixture(),c=createCompetitors({state,crypto:vault('test'),clock:()=>now,read:async p=>p.includes('price_to_win')?{status:'winning',current_price:100,currency_id:'BRL',winner:{item_id:OWN,price:100,currency_id:'BRL'}}:[{code:200,body:item(OWN,100,1)}]});assert.equal((await c.load(OWN)).rows.length,0);
});
const request=async(app,url,{method='GET',body='',headers={}}={})=>{let status,h,html;await app({url,method,headers,async *[Symbol.asyncIterator](){if(body)yield body;}},{writeHead(s,v){status=s;h=v;},end(v){html=v;}});return {status,h,html};};
test('comparison routes require a saved own item and signed mutation ticket; same-origin redirect and filters survive save',async()=>{
 const state=fixture(false),crypto=vault('secret');state.put('ml-session',crypto.encrypt({kind:'mercado-livre',access_token:'test',refresh_token:'refresh',user_id:1,expiresAt:now+3600000,sessionExpires:now+86400000}));
 const app=createApp({state,env:{SESSION_SECRET:'secret',ML_CLIENT_ID:'id',ML_CLIENT_SECRET:'secret',APP_BASE_URL:'https://example.workers.dev'},clock:()=>now,schedule:()=>{},fetcher:async()=>({ok:true,json:async()=>[{code:200,body:item(OWN,100,1)}]})}),url='/mercado-livre?produto='+OWN+'&concorrentes=1&inicio=2026-10-01&fim=2026-10-31';const page=await request(app,url);assert.equal(page.status,200);assert.ok(page.html.includes('Concorrentes do seu produto'));const ticket=page.html.match(/action="\/mercado-livre\/concorrentes"><input type="hidden" name="ticket" value="([^"]+)"/)[1];
 const payload=new URLSearchParams({id:OWN,ticket,list:OTHER,action:'save',return:url}).toString();assert.equal((await request(app,'/mercado-livre/concorrentes',{method:'POST',body:payload,headers:{'sec-fetch-site':'cross-site'}})).status,403);
 const saved=await request(app,'/mercado-livre/concorrentes',{method:'POST',body:payload});assert.equal(saved.status,303);assert.ok(saved.h.Location.includes('inicio=2026-10-01'));assert.deepEqual(state.get('ml-competitor-settings:'+OWN).ids,[OTHER]);
 assert.equal((await request(app,'/mercado-livre/concorrentes',{method:'POST',body:new URLSearchParams({id:OWN,ticket:'fake',action:'save',list:WIN}).toString()})).status,403);
 assert.equal((await request(app,'/mercado-livre?produto=MLB111111&concorrentes=1')).status,404);
});

test('automatic keyword search preserves relevance order, excludes own seller, deduplicates and saves the first five',async()=>{
 const state=fixture(false);let requests=[];const ids=['MLB111111','MLB222222','MLB333333','MLB444444','MLB555555','MLB666666'];
 const c=createCompetitors({state,crypto:vault('test'),clock:()=>now,read:async p=>{requests.push(p);if(p.startsWith('sites/MLB/search?'))return {results:[item(OWN,100,1),item('MLB999999',90,1),...ids.map((id,i)=>item(id,90+i)),item(ids[0],90)]};return [{code:200,body:item(OWN,100,1)}];}});
 const r=await c.load(OWN);assert.equal(r.searchCount,5);assert.deepEqual(r.rows.filter(v=>v.automatic).map(v=>v.id),ids.slice(0,5));assert.equal(r.rows[0].rank,3);assert.equal(r.rows[0].difference,-10);assert.ok(requests[0].includes('q=Produto'));await c.load(OWN);assert.equal(requests.length,2);assert.ok(c.render(r,new URL('https://example/mercado-livre')).includes('Palavras-chave pesquisadas'));
});
