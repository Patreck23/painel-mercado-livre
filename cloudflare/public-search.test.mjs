import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSearchHTML,publicSearch} from './public-search.mjs';
import {createCompetitors} from './competitors.mjs';
import {vault} from './app.mjs';
const card=(id,title='Produto',price='59',cents='05')=>'<div class="andes-card poly-card poly-card--grid-card"><img class="poly-component__picture" src="https://http2.mlstatic.com/image.webp"><h3><a href="https://www.mercadolivre.com.br/produto/up/MLBU123456#position=2&amp;wid='+id+'&amp;sid=search" class="poly-component__title">'+title+'</a></h3><span class="poly-component__seller">Outra loja</span><div class="poly-price__current"><span class="andes-money-amount__fraction">'+price+'</span><span class="andes-money-amount__cents andes-money-amount__cents--superscript-24">'+cents+'</span></div><div>Grátis</div></div>';
test('public listing card parser reads actual current price, listing identity and visible relevance order',()=>{
 const html=card('MLB123456','Produto &amp; teste')+card('MLB654321','Segundo','1.203','90'),rows=parseSearchHTML(html);assert.equal(rows.length,2);assert.equal(rows[0].id,'MLB123456');assert.equal(rows[0].price,59.05);assert.equal(rows[1].price,1203.9);assert.equal(rows[1].rank,2);assert.equal(rows[0].title,'Produto & teste');assert.ok(rows[0].link.includes('wid=MLB123456'));assert.equal(rows[0].freeShipping,true);assert.equal(rows[0].full,null);assert.equal(parseSearchHTML(html.replaceAll('www.mercadolivre.com.br','evil.example')).length,0);
});
test('public search never transmits account credentials and stops on denial instead of retrying challenges',async()=>{
 let calls=0;await assert.rejects(publicSearch({keywords:'Produto',fetcher:async(url,opts)=>{calls++;assert.equal(new URL(url).hostname,'lista.mercadolivre.com.br');assert.equal(opts.headers.Authorization,undefined);return {status:403,ok:false};}}),/http_403/);assert.equal(calls,1);
});
test('when API search is denied, public results fill the first five competitor slots automatically and cache the source',async()=>{
 const store=new Map(),state={get:k=>store.get(k),put:(k,v)=>store.set(k,v),list:p=>[...store].filter(([k])=>k.startsWith(p))};state.put('ml-item:MLB123456',{item:{id:'MLB123456',title:'Produto',catalog:false}});state.put('ml-user',{user:{id:9}});let fetches=0;
 const c=createCompetitors({state,clock:()=>100000000,crypto:vault('test'),read:async p=>{if(p.startsWith('sites/'))throw Error('ml_read_403');return [{status_code:200,body:{id:'MLB123456',seller_id:9,price:65,currency_id:'BRL'}}];},fetcher:async()=>{fetches++;return {ok:true,status:200,text:async()=>['MLB123456','MLB111111','MLB222222','MLB333333','MLB444444','MLB555555','MLB666666'].map(id=>card(id)).join('')};}});
 const r=await c.load('MLB123456');assert.equal(r.searchCount,5);assert.equal(r.searchReason,null);assert.equal(r.rows.filter(v=>v.automatic).length,5);assert.ok(Math.abs(r.rows[0].difference+5.95)<0.000001);assert.equal(r.rows[0].rank,2);assert.equal(r.searchSource,'Listagem pública do Mercado Livre');await c.load('MLB123456');assert.equal(fetches,1);assert.ok(c.render(r,new URL('https://example/mercado-livre')).includes('Listagem pública'));
});

test('public search stops before following an authentication redirect',async()=>{
 let calls=0;await assert.rejects(publicSearch({keywords:'Produto',fetcher:async()=>{calls++;return {status:302,ok:false,headers:new Headers({location:'https://www.mercadolivre.com/jms/mlb/lgz/login?go=private'})};}}),/requires_login/);assert.equal(calls,1);
});
