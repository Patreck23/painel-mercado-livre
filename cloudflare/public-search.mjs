// Read only the rendered listing cards. Never execute scripts or send account tokens.
const decode=s=>String(s||'').replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi,x=>{const m={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};if(x[1]==='#'){const n=x[2].toLowerCase()==='x'?parseInt(x.slice(3,-1),16):parseInt(x.slice(2,-1),10);return n<=0x10ffff?String.fromCodePoint(n):'';}return m[x.slice(1,-1)]||x;});
const plain=s=>decode(s.replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const attr=(tag,name)=>decode(tag.match(new RegExp('\\b'+name+'=["\x27]([^"\x27]*)["\x27]','i'))?.[1]||'');
export function parseSearchHTML(html){
 const starts=[...html.matchAll(/<div\b[^>]*\bclass=["'][^"']*\bpoly-card(?:\s|["'])[^>]*>/gi)].map(m=>m.index),rows=[];
 for(let i=0;i<starts.length&&rows.length<40;i++){
  const block=html.slice(starts[i],starts[i+1]??html.length),title=block.match(/<a\b[^>]*\bclass=["'][^"']*\bpoly-component__title\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);if(!title)continue;
  const href=attr(title[0].slice(0,title[0].indexOf('>')+1),'href');let u;try{u=new URL(href);}catch{continue;}if(u.protocol!=='https:'||!/(^|\.)mercadolivre\.com\.br$/.test(u.hostname))continue;
  const code=href.match(/[?&#]wid=(MLB\d{6,20})(?:&|$)/i)?.[1]||('MLB'+(u.pathname.match(/\/MLB-?(\d{6,20})(?:-|\/|$)/i)?.[1]||''));if(!/^MLB\d{6,20}$/.test(code))continue;
  const current=block.slice(block.indexOf('poly-price__current')),fraction=current.match(/class=["'][^"']*andes-money-amount__fraction[^"']*["'][^>]*>([^<]+)/i)?.[1],cents=current.match(/class=["'][^"']*andes-money-amount__cents(?:\s|["'])[^>]*>([^<]+)/i)?.[1];
  const price=fraction!==undefined?Number(fraction.replace(/\./g,'')+'.'+(cents||'00')):null,img=block.match(/<img\b[^>]*\bclass=["'][^"']*poly-component__picture[^"']*["'][^>]*>/i)?.[0]||'',photo=attr(img,'src'),seller=block.match(/<span\b[^>]*\bclass=["'][^"']*poly-component__seller[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
  if(/[?&#]wid=/.test(href))u.searchParams.set('wid',code);u.hash='';rows.push({id:code,title:plain(title[1]),price:Number.isFinite(price)?price:null,currency:'BRL',seller:'',sellerName:seller?plain(seller):null,status:'active',link:u.href,photo:/^https:\/\/[^/]*mlstatic\.com\//.test(photo)?photo:'',freeShipping:/Grátis|Frete gr[aá]tis/i.test(plain(block))?true:null,full:/Enviado pelo FULL/.test(block)?true:null,condition:null,rank:rows.length+1,publicSearch:true});
 }
 return rows;
}
export async function publicSearch({fetcher,keywords}){
 let target='https://lista.mercadolivre.com.br/'+encodeURIComponent(keywords.toLowerCase().replace(/\s+/g,'-'));
 let response=await fetcher(target,{redirect:'manual',headers:{Accept:'text/html'},signal:AbortSignal.timeout(20000)});
 if([301,302,303,307,308].includes(response.status)){const next=new URL(response.headers.get('location')||'',target);if(/\/(?:jms|login|account-verification|security|auth)(?:\/|$)/i.test(next.pathname))throw Error('public_search_requires_login');if(next.protocol!=='https:'||!['lista.mercadolivre.com.br','www.mercadolivre.com.br'].includes(next.hostname))throw Error('public_search_redirect_'+next.hostname.replace(/[^a-z0-9.]/gi,''));target=next.href;response=await fetcher(target,{redirect:'manual',headers:{Accept:'text/html'},signal:AbortSignal.timeout(20000)});}
 if(!response.ok)throw Error('public_search_http_'+response.status);const html=await response.text();if(html.length>8000000)throw Error('public_search_size');const results=parseSearchHTML(html);if(!results.length)throw Error('public_search_no_cards');return {results,url:target};
}
