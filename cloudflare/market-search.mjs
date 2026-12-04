const ENDPOINT='https://api.scavio.dev/api/v1/mercadolibre/search';
const safeURL=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/(^|\.)mercadolivre\.com\.br$/.test(u.hostname)?u.href:'';}catch{return '';}};
const safePhoto=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/(^|\.)mlstatic\.com$/.test(u.hostname)?u.href:'';}catch{return '';}};
const number=v=>Number.isFinite(v)?v:null;
export function createMarketSearch({state,fetcher,env,clock=()=>Date.now()}){
 const configured=()=>!!String(env.SCAVIO_API_KEY||'').trim();
 async function search(keywords){
  if(!configured())throw Error('market_search_key_missing');
  const query=String(keywords).trim().slice(0,160),cacheKey='ml-market-search:'+query.toLowerCase(),cached=state.get(cacheKey),now=clock();
  if(cached&&now-cached.updated<(cached.error?3600000:86400000)){if(cached.error)throw Error(cached.error);return cached;}
  const day=new Date(now).toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}),budget=state.get('ml-market-search-budget')||{total:0,day,count:0};if(budget.day!==day){budget.day=day;budget.count=0;}
  // 5 pages/day, 25 total pages by default: up to 50 provider credits for initial setup.
  const daily=5,total=25;if(budget.count>=daily)throw Error('market_search_daily_limit');if(budget.total>=total)throw Error('market_search_setup_limit');
  budget.count++;budget.total++;state.put('ml-market-search-budget',budget);
  try{
   const response=await fetcher(ENDPOINT,{method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+String(env.SCAVIO_API_KEY).trim(),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({country:'br',query,sort:'relevance',page:1}),signal:AbortSignal.timeout(45000)});
   if(!response.ok)throw Error('market_search_http_'+response.status);const payload=await response.json();if(!Array.isArray(payload?.data?.results))throw Error('market_search_invalid_response');
   const results=payload.data.results.map((r,i)=>({id:String(r.item_id||''),title:String(r.title||''),seller:String(r.seller?.seller_id??r.seller?.id??''),sellerName:r.seller?.name?String(r.seller.name):null,price:number(r.price),currency:r.currency||null,photo:safePhoto(r.image_url||r.thumbnail||r.image),link:safeURL(r.url),freeShipping:typeof r.free_shipping==='boolean'?r.free_shipping:null,full:typeof r.full_fulfillment==='boolean'?r.full_fulfillment:null,condition:r.condition||null,status:'active',rank:Number.isInteger(r.position)&&r.position>0?r.position:i+1,sponsored:r.sponsored===true,publicSearch:true,externalSearch:true,rating:number(r.rating),reviews:number(r.review_count)})).filter(r=>/^MLB\d{6,20}$/.test(r.id)&&r.title&&r.currency==='BRL').sort((a,b)=>a.rank-b.rank);
   const data={results,query,updated:now,source:'Busca do Mercado Livre via Scavio',filters:Array.isArray(payload.data.auto_applied_filters)?payload.data.auto_applied_filters:[]};state.put(cacheKey,data);return data;
  }catch(error){const code=/^market_search_(http_\d{3}|invalid_response)$/.test(error.message)?error.message:'market_search_unavailable';state.put(cacheKey,{error:code,updated:now});throw Error(code);}
 }
 return {configured,search};
}
export function marketSearchMessage(code){return ({market_search_key_missing:'A busca automática alternativa está preparada. Falta configurar o Secret SCAVIO_API_KEY na Cloudflare.',market_search_daily_limit:'O limite de cinco novas pesquisas de hoje foi atingido. As consultas salvas continuam disponíveis.',market_search_setup_limit:'As 25 pesquisas do teste inicial foram utilizadas. A integração não fará novas chamadas sem revisão do limite.',market_search_http_401:'A Scavio recusou a chave configurada. Confira o Secret SCAVIO_API_KEY.',market_search_http_402:'A Scavio informou falta de créditos. Nenhum plano ou crédito foi comprado pelo painel.',market_search_http_429:'A Scavio informou limite de consultas. Os resultados salvos foram preservados.'})[code]||'A fonte alternativa está indisponível nesta consulta. Os dados anteriores foram preservados.';}
