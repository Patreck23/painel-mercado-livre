import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMarketSearch} from './market-search.mjs';
import {createCompetitors} from './competitors.mjs';
import {vault} from './app.mjs';
const memory=()=>{const m=new Map();return {get:k=>structuredClone(m.get(k)),put:(k,v)=>m.set(k,structuredClone(v)),list:p=>[...m].filter(([k])=>k.startsWith(p))};};
const row=(id,pos)=>({item_id:id,title:'Anúncio concorrente',price:59.05,currency:'BRL',url:'https://produto.mercadolivre.com.br/'+id.replace('MLB','MLB-')+'-produto',position:pos,sponsored:pos===2,free_shipping:true,full_fulfillment:false});
test('alternative search uses only its own key and public keywords, preserves placement, caches across restarts and caps consumption',async()=>{
 const state=memory(),env={SCAVIO_API_KEY:'test-only'},now=Date.parse('2026-12-04T00:00:00Z');let calls=0;
 const args={state,env,clock:()=>now,fetcher:async(url,opts)=>{calls++;assert.equal(url,'https://api.scavio.dev/api/v1/mercadolibre/search');assert.equal(opts.headers.Authorization,'Bearer test-only');assert.deepEqual(JSON.parse(opts.body),{country:'br',query:calls===1?'Produto':'Produto '+calls,sort:'relevance',page:1});return {ok:true,json:async()=>({data:{results:[row('MLB123456',2),row('MLB654321',1)]}})};}};
 let service=createMarketSearch(args);assert.equal((await service.search('Produto')).results[0].rank,1);service=createMarketSearch(args);await service.search('Produto');assert.equal(calls,1);for(let i=2;i<=5;i++)await service.search('Produto '+i);await assert.rejects(service.search('Sexta'),/daily_limit/);assert.equal(calls,5);
});
test('missing credentials never start provider calls; failed calls are cached and cannot leak response bodies',async()=>{
 const state=memory();let calls=0;const fetcher=async()=>{calls++;return {ok:false,status:401,text:async()=>'credential must not leak'};};await assert.rejects(createMarketSearch({state,env:{},fetcher}).search('produto'),/key_missing/);assert.equal(calls,0);const s=createMarketSearch({state,env:{SCAVIO_API_KEY:'test'},fetcher,clock:()=>1000});await assert.rejects(s.search('produto'),/http_401/);await assert.rejects(s.search('produto'),/http_401/);assert.equal(calls,1);
});
test('automatic external results exclude own ads, retain sponsored position and never compare Pix against normal own prices',async()=>{
 const state=memory();state.put('ml-item:MLB123456',{item:{id:'MLB123456',title:'Produto',catalog:false}});state.put('ml-user',{user:{id:9}});const ids=['MLB111111','MLB222222','MLB333333','MLB444444','MLB555555','MLB666666'];
 const c=createCompetitors({state,env:{SCAVIO_API_KEY:'test'},crypto:vault('test'),clock:()=>1000,read:async p=>{if(p.startsWith('sites'))throw Error('ml_read_403');return [{status_code:200,body:{id:'MLB123456',seller_id:9,price:65,currency_id:'BRL'}},{status_code:200,body:{id:ids[0],seller_id:10,price:80,currency_id:'BRL'}}];},fetcher:async url=>url.startsWith('https://api.scavio.dev/')?{ok:true,json:async()=>({data:{results:[row('MLB123456',1),...ids.map((id,i)=>row(id,i+2))]}})}:{ok:false,status:403}});
 const r=await c.load('MLB123456');assert.equal(r.searchCount,5);assert.equal(r.searchReason,null);assert.equal(r.searchSource,'Busca do Mercado Livre via Scavio');assert.equal(r.rows[0].price,59.05);assert.equal(r.rows[0].difference,null);assert.equal(r.rows[0].sponsored,true);assert.ok(c.render(r,new URL('https://example/mercado-livre')).includes('Patrocinado'));
});
