"use strict";
/* Grit&Gigs PULSE frontend. Real API only: every write goes to the server
   first and the UI updates only on success. Signed-out shows real public
   data from bootstrap/explore, or an honest empty state with a login CTA. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
/* Number inputs (brand-lime-105): mouse wheel over a focused amount field
   must scroll the page, never silently change the typed amount. Blurring
   on wheel keeps the value exactly as entered; typing and the spinner
   arrows still work when the user deliberately uses them. */
document.addEventListener("wheel",e=>{const t=e.target;if(t instanceof HTMLInputElement&&t.type==="number"&&document.activeElement===t)t.blur();},{passive:true,capture:true});
const P={home:'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',compass:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5-5 2 2-5z',plus:'M12 5v14M5 12h14',wallet:'M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Zm13 7h.01',
users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',help:'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',briefcase:'M3 8h18v11H3zM9 8V5h6v3M3 13h18',shield:'M12 3l8 3v6c0 4.5-3.4 7.7-8 9-4.6-1.3-8-4.5-8-9V6zM9 12l2 2 4-4',message:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',bell:'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.3-4.3',heart:'M19.8 5.1a5 5 0 0 0-7.1 0L12 5.8l-.7-.7a5 5 0 1 0-7.1 7.1l7.8 7.8 7.8-7.8a5 5 0 0 0 0-7.1Z',comment:'M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z',share:'M22 2 11 13M22 2l-7 20-4-9-9-4z',bookmark:'M6 3h12v18l-6-4-6 4z',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',flame:'M12 22c4 0 7-2.7 7-6.5 0-3-2-5.5-3.5-7C14 6.8 13 5 13 2c-3 2-5 5-5 8-1-.5-1.8-1.4-2.3-2.8C4.6 8.8 5 10 5 13c0 5 3 9 7 9Z',clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5l3 2',chart:'M4 20V10M10 20V4M16 20v-8M22 20H2',check:'m4 12 5 5L20 6',x:'M18 6 6 18M6 6l12 12',grid:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',user:'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-3a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5.4 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z',trophy:'M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0zM7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1',pin:'M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',camera:'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',send:'M22 2 11 13M22 2l-7 20-4-9-9-4z',more:'M5 12h.01M12 12h.01M19 12h.01',flag:'M5 21V4m0 1h12l-2.5 4L17 13H5',edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',trash:'M3 6h18M8 6V4h8v2m1 0-1 14H8L7 6',download:'M12 3v12m0 0 4-4m-4 4-4-4M4 21h16',back:'m15 6-6 6 6 6',zap:'M13 2 4 14h6l-1 8 9-12h-6z',lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',video:'M3 7h13v10H3zM16 10l5-3v10l-5-3',poll:'M5 20V10M12 20V4M19 20v-7',book:'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',calendar:'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 5h16M8 3v4M16 3v4',paperclip:'M21 12.5 12.5 21a5.5 5.5 0 0 1-7.8-7.8L13 4.9a3.7 3.7 0 0 1 5.2 5.2l-8.2 8.2a1.8 1.8 0 0 1-2.6-2.6l7.4-7.4',reply:'M9 17 4 12l5-5M4 12h9a7 7 0 0 1 7 7v1',copy:'M8 8h12v12H8zM4 4h12v12',forward:'m15 17 5-5-5-5M20 12H11a7 7 0 0 0-7 7v1',thumb:'M7 21V10M7 10l4-7c1.5 0 2.5 1 2.3 2.5L12.5 10H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 20H7z',target:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-4a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1Z',hub:'M8 18a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm8 0a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',team:'M9 20a4 4 0 0 0-8 0M5 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm14 8a4 4 0 0 0-3-3.9M16 5.2a3.5 3.5 0 0 1 0 6.6M19 3v6M16 6h6',building:'M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M15 10h3a1 1 0 0 1 1 1v10M3 21h18M8 8h3M8 12h3M8 16h3',checkcircle:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-9 3 3 5.5-6',xcircle:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-3.5-12.5 7 7m0-7-7 7',upload:'M12 16V4m0 0-4 4m4-4 4 4M4 16v4h16v-4',star:'m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7l-5.4 2.9 1.1-6L3.2 9.4l6.1-.8Z',box:'M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2Z M3.3 8.3 12 13.3l8.7-5M12 13.3V21',link:'M10 14a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 5.9M14 10a5 5 0 0 0-7.1 0L4.5 12.4a5 5 0 0 0 7.1 7.1L13 18.1',scale:'M12 3v18M6 21h12M12 6 5 6m7 0 7 0M5 6l-2.5 6a3.5 3.5 0 0 0 5 0L5 6Zm14 0-2.5 6a3.5 3.5 0 0 0 5 0L19 6Z'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]||P.home}"/></svg>`;
/* Notification icon by type: follow people, like heart, comment bubble,
   mission target, payment wallet, hub circles, message, system bell,
   team, dispute shield. Consistent 24px stroke icons, centered chips. */
function notifIcon(n){
  const t=String(n?.type||"").toUpperCase(),h=(t+" "+String(n?.title||"")).toUpperCase();
  let k="system",ic="bell";
  if(/FOLLOW/.test(h)){k="follow";ic="users"}
  else if(/LIKE/.test(h)){k="like";ic="heart"}
  else if(/COMMENT|REPLY/.test(h)){k="comment";ic="comment"}
  else if(/TEAM/.test(h)){k="team";ic="team"}
  else if(/DISPUTE/.test(h)){k="dispute";ic="shield"}
  else if(/WITHDRAW|PAYMENT|ESCROW|WALLET|RELEASED|REFUND|CREDIT/.test(h)){k="payment";ic="wallet"}
  else if(/MISSION|SUBMISSION|APPROVED|REJECTED|CAMPAIGN/.test(h)){k="mission";ic=/APPROVED/.test(h)?"checkcircle":/REJECTED/.test(h)?"xcircle":/SUBMISSION/.test(h)?"upload":"target"}
  else if(/MESSAGE/.test(h)){k="message";ic="message"}
  else if(/COMMUNITY|HUB/.test(h)){k="hub";ic="hub"}
  else if(/BUSINESS|VERIFICATION/.test(h)){k="business";ic="building"}
  else if(/REVIEW/.test(h)){k="review";ic="star"}
  else if(/ORDER|DELIVER/.test(h)){k="order";ic="box"}
  else if(/CHAIN/.test(h)){k="chain";ic="link"}
  else if(/KYC|SECURITY|ACCOUNT/.test(h)){k="account";ic="lock"}
  return `<span class="ntf-ico ntf-${k}" aria-hidden="true">${icon(ic)}</span>`;
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* Public link normalize (brand-lime-105): example.in, www.example.com,
   http://example.co.in — any TLD, stored/opened as https. Private/local
   hosts, IP literals, credentials and non-web schemes are rejected. */
function normalizePublicLink(v){
 const raw=String(v??"").trim();
 if(!raw||raw.length>500||/[\s\\\u0000-\u001f\u007f]/.test(raw))return null;
 let cand;
 if(raw.startsWith("//"))cand="https:"+raw;
 else if(/^https?:\/\//i.test(raw))cand=raw.replace(/^https?/i,"https");
 else if(/^[a-z][a-z0-9+.-]*:/i.test(raw)&&!/^[a-z0-9-]+(\.[a-z0-9-]+)+:\d+(?:[/?#]|$)/i.test(raw))return null;
 else cand="https://"+raw;
 let u;try{u=new URL(cand)}catch(e){return null}
 if(u.protocol!=="https:"||u.username||u.password)return null;
 if(u.port&&u.port!=="80"&&u.port!=="443")return null;
 u.port="";
 const host=u.hostname.toLowerCase().replace(/\.$/,"");
 if(!host||host.length>253||host==="localhost"||host==="metadata.google.internal"||host==="instance-data")return null;
 if([".localhost",".local",".internal",".home.arpa",".invalid"].some(x=>host.endsWith(x)))return null;
 const labels=host.split(".");
 if(labels.length<2||labels.some(l=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)))return null;
 if(!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(labels[labels.length-1]))return null;
 u.hostname=host;return u.href;
}
/* Auto-link URLs in user text (brand-lime-105): http/https/www always,
   bare domains only on a real TLD, href normalized to https, punctuation
   trimmed. Tech/file names (Next.js, Node.js, index.html, photo.jpg,
   main.py) are NOT links and must never turn lime. */
const LINK_TLDS=new Set(("com org net info biz name pro mobi asia tel travel jobs edu gov mil int aero museum coop post geo kid kids "+
"app dev page site online store shop tech xyz club top vip work life live today world company business agency studio design designs art arts blog news media social network digital marketing services solutions systems technology software cloud host website domain email group team center centre city town land house home kitchen restaurant cafe bar pub beer wine coffee pizza farm garden flowers gifts jewelry beauty fashion clothing shoes watch toys games game play fun love dating photo photos pics gallery camera ink tattoo graphics finance money bank insurance health care clinic dental doctor lawyer legal attorney accounting tax consulting training education school academy university college institute courses degree science engineering data analytics ai").split(" "));
const LINK_FILE_EXT=new Set(("js ts jsx tsx mjs cjs json html htm css scss less py rb php java class go rs sh pl pm sql xml yml yaml toml md txt pdf doc docx xls xlsx ppt pptx csv jpg jpeg png gif svg webp ico mp3 mp4 mov avi zip rar tar gz exe dll apk dmg cc cs fs vb kt db log env cfg ini bat cmd lua dart swift").split(" "));
function isRealTextLink(url){
 if(/^https?:\/\//i.test(url)||/^www\./i.test(url))return true;
 const host=url.split(/[/?#:]/)[0].toLowerCase(),labels=host.split("."),tld=labels[labels.length-1];
 if(!tld||LINK_FILE_EXT.has(tld))return false;
 if(tld.length===2)return true; /* real ccTLD: .in .co .io .ai .uk ... */
 return LINK_TLDS.has(tld);
}
function linkify(s){
 const raw=String(s??"");let out="",last=0;
 const re=/(?<![\w@.-])(?:https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{1,5})?(?:[/?#][^\s<>"']*)?)/gi;let m;
 while((m=re.exec(raw))){
  let url=m[0],tail="";
  while(url&&/[.,;:!?]$/.test(url)){tail=url.slice(-1)+tail;url=url.slice(0,-1)}
  for(const[open,close]of[["(",")"],["[","]"],["{","}"]]){
   while(url.endsWith(close)&&url.split(close).length>url.split(open).length){tail=close+tail;url=url.slice(0,-1)}
  }
  const href=isRealTextLink(url)?normalizePublicLink(url):null;
  if(!url||!href){out+=esc(raw.slice(last,m.index+m[0].length));last=m.index+m[0].length;continue}
  out+=esc(raw.slice(last,m.index))+`<a class="text-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`+esc(tail);
  last=m.index+m[0].length;
 }
 return out+esc(raw.slice(last));
}
const num=v=>Number(v||0).toLocaleString("en-IN");
const rs=v=>"\u20B9"+num(v);
const gritScoreValue=m=>{const g=m?.gritScore??m?.grit_score;const v=typeof g==="number"?g:g?.score;return v===undefined||v===null||isNaN(Number(v))?null:Number(v)};
const gritScoreStats=m=>{const g=m?.gritScore;return (g&&typeof g==="object"&&g.stats&&typeof g.stats==="object")?g.stats:{}};
const plural=(n,one,many)=>num(n)+" "+(Number(n)===1?one:(many||one+"s"));
function dedupeBy(list,key){const seen=new Set();return asList(list).filter(x=>{const k=String(key(x)??"");if(!k||seen.has(k))return false;seen.add(k);return true})}
const dedupePeople=list=>{const seen=new Set();return asList(list).filter(u=>{const cands=[u.name,((u.first_name||u.firstName||"")+" "+(u.last_name||u.lastName||"")).trim()].filter(Boolean).sort((a,b)=>String(b).length-String(a).length);
 const name=String(cands[0]||"").normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g,"").toLowerCase().replace(/\b(approved|verified)\b/g," ").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
 const gg=u.gg_id||u.ggId||"";
 const keys=[u.id?"id:"+u.id:"",gg?"gg:"+String(gg).toUpperCase():"",u.email?"em:"+String(u.email).toLowerCase():"",name?"nm:"+name:""].filter(Boolean);
 if(keys.some(k=>seen.has(k)))return false;keys.forEach(k=>seen.add(k));return true})};
function walletBalance(){const v=state.cache.wallet?.balance??state.cache.bizBilling?.walletBalance??state.cache.bizPlan?.walletBalance??state.me?.wallet?.balance??state.me?.balance;return v===undefined||v===null?null:Number(v)}
function syncWalletSummary(w){if(!w)return;syncWalletBalance(w.balance);if(state.me){state.me.totalEarned=w.totalEarned??state.me.totalEarned;state.me.wallet={...(state.me.wallet||{}),...w}}if(state.homeStats&&w.totalEarned!==undefined)state.homeStats.totalEarnings=w.totalEarned}
function syncWalletBalance(v){if(v===undefined||v===null||isNaN(Number(v)))return;const bal=Number(v);
  if(state.me){state.me.balance=bal;state.me.wallet={...(state.me.wallet||{}),balance:bal}}
  if(state.cache.wallet)state.cache.wallet.balance=bal;
  if(state.cache.bizPlan)state.cache.bizPlan.walletBalance=bal;
  if(state.cache.bizBilling)state.cache.bizBilling.walletBalance=bal}
const moneyText=s=>String(s??"").replace(/\b(?:Rs\.?|INR)\s*(?=[\d])/g,"\u20B9");
const cleanNotifText=s=>moneyText(String(s??"").replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,"")).replace(/\s{2,}/g," ").replace(/\s+([,.;:!?])/g,"$1").trim();
/* GritScore base is 300 (valid score, show it). Unknown/not-loaded = dash,
   never "Building" for a signed-in user whose score simply has not loaded. */
const gritScoreDisplay=v=>{const n=(v&&typeof v==="object")?v.score:v;return n===null||n===undefined||isNaN(Number(n))?"—":Number(n)<300?"Building":num(n)};
const totalEarnedValue=()=>{const v=state.cache.wallet?.totalEarned??state.me?.wallet?.totalEarned??state.me?.totalEarned??state.homeStats?.totalEarnings;return v===null||v===undefined?null:Number(v)};
const WITHDRAW_REFLECT_NOTE="Money will reflect within 42 hours after approval.";
function fmtDate(x){if(!x)return"";const d=new Date(x);return isNaN(d)?String(x):d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}
function timeAgo(x){if(!x)return"";const s=(Date.now()-new Date(x))/1e3;if(isNaN(s))return String(x);if(s<60)return"now";if(s<3600)return Math.floor(s/60)+"m";if(s<86400)return Math.floor(s/3600)+"h";if(s<604800)return Math.floor(s/86400)+"d";return fmtDate(x)}

/* ---------- API (existing auth token handling, reused) ---------- */
const pulseToken=()=>localStorage.getItem("se_token");
const signedIn=()=>!!pulseToken();
const cachedUser=()=>{try{return JSON.parse(localStorage.getItem("se_user")||"null")}catch(e){return null}};
let authPending=!!pulseToken();
async function api(path,opts={},retried=false){
  const isForm=typeof FormData!=="undefined"&&opts.body instanceof FormData;
  const ctl=typeof AbortController!=="undefined"?new AbortController():null;
  const timer=ctl?setTimeout(()=>ctl.abort(),12000):null;
  let r;try{r=await fetch("/api"+path,{...opts,signal:ctl?.signal,headers:{...(isForm?{}:{"Content-Type":"application/json"}),...(pulseToken()?{Authorization:"Bearer "+pulseToken()}:{}),...(opts.headers||{})}})}catch(e){throw new Error(e?.name==="AbortError"?"Request timed out. Check connection and try again.":(e?.message||"Network error"))}finally{if(timer)clearTimeout(timer)}
  if(opts.raw){if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.message||"Request failed ("+r.status+")")}return r}
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&!retried&&localStorage.getItem("se_refresh")){
    try{const rr=await fetch("/api/auth/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({refreshToken:localStorage.getItem("se_refresh")})});
      const rd=await rr.json();const nt=rd.data?.accessToken||rd.accessToken;
      if(nt){localStorage.setItem("se_token",nt);if(rd.data?.refreshToken)localStorage.setItem("se_refresh",rd.data.refreshToken);return api(path,opts,true)}}catch(e){}
  }
  if(r.status===401&&pulseToken()&&!path.startsWith("/auth/")){
    localStorage.removeItem("se_token");localStorage.removeItem("se_refresh");localStorage.removeItem("se_user");
    state.me=null;setTimeout(()=>{render();toast("Session expired. Please log in again.",true)},0);
  }
  if(!r.ok||d.success===false)throw new Error(d.message||d.error||"Request failed ("+r.status+")");
  return d.data!==undefined?d.data:d;
}
const pulseApi=api;
const post=(p,b)=>api(p,{method:"POST",body:JSON.stringify(b??{})});
async function uploadFile(file,path="/pulse/uploads",field="file"){
  const fd=new FormData();fd.append(field,file);
  const d=await api(path,{method:"POST",body:fd});
  const url=d?.url||d?.file?.url||d?.files?.[0]?.url||d?.files?.[0]||d?.path;
  if(!url)throw new Error("Upload finished but no file URL came back");
  return typeof url==="string"?url:url.url;
}
async function openAuthed(url){
  /* Evidence and other private files: fetch with the auth header, open blob. */
  const abs=/^https?:\/\//.test(url)?url:(url.startsWith("/")?url:"/"+url);
  const r=await api(abs.replace(/^\/api/,""),{raw:true}).catch(()=>null);
  if(!r){window.open(abs,"_blank","noopener");return}
  const blob=await r.blob();const obj=URL.createObjectURL(blob);
  window.open(obj,"_blank","noopener");setTimeout(()=>URL.revokeObjectURL(obj),60000);
}
/* Evidence lightbox (brand-lime-105): image/video/PDF preview inside the
   platform popup, never a new tab. Private files fetched with auth header. */
let evLightbox={urls:[],idx:0,objUrl:null,seq:0};
function evKind(mime,url){
  const m=String(mime||"").toLowerCase(),u=String(url||"").split(/[?#]/)[0].toLowerCase();
  if(m.startsWith("image/")||/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(u))return"image";
  if(m.startsWith("video/")||/\.(mp4|webm|mov|m4v)$/.test(u))return"video";
  if(m==="application/pdf"||/\.pdf$/.test(u))return"pdf";
  return"file";
}
function evLightboxShell(body,downloadUrl,downloadName){
  const{urls,idx}=evLightbox,total=urls.length;
  modal(`${modalHead("Evidence preview",`Evidence file ${idx+1}${total>1?` of ${total}`:""}`)}
   <div class="ev-lightbox">${body}</div>
   <div class="ev-lightbox-actions">
    ${total>1?`<button class="btn ghost small" data-evidence-nav="-1" ${idx===0?"disabled":""}>${icon("back")} Prev</button>`:""}
    ${downloadUrl?`<a class="btn small ev-download" href="${esc(downloadUrl)}" download="${esc(downloadName||"evidence")}" target="_blank" rel="noopener">${icon("download")} Download</a>`:""}
    ${total>1?`<button class="btn ghost small" data-evidence-nav="1" ${idx>=total-1?"disabled":""}>Next ${icon("back")}</button>`:""}
    <button class="btn ghost small" data-close>Close</button>
   </div>`,"modal-evidence");
}
async function openEvidencePreview(urls,idx=0){
  evLightbox.urls=urls;evLightbox.idx=Math.min(Math.max(idx,0),urls.length-1);
  const seq=++evLightbox.seq,url=urls[evLightbox.idx];
  if(evLightbox.objUrl){URL.revokeObjectURL(evLightbox.objUrl);evLightbox.objUrl=null}
  evLightboxShell(`<div class="pulse-loader"><span class="ev-loading-ring" aria-hidden="true"></span><p>Loading preview...</p></div>`);
  let src=url,mime="",name="evidence-"+(evLightbox.idx+1);
  try{
    if(!/^https?:\/\//i.test(url)){
      const abs=url.startsWith("/")?url:"/"+url;
      const path=abs.startsWith("/api/")?abs:abs.startsWith("/uploads/")?abs:"/api"+abs;
      const r=await fetch(path,{headers:pulseToken()?{Authorization:"Bearer "+pulseToken()}:{}});
      if(!r.ok)throw new Error("Could not load this evidence file ("+r.status+")");
      const blob=await r.blob();mime=blob.type;
      const cd=r.headers.get("content-disposition")||"";
      const nm=cd.match(/filename="?([^";]+)"?/i);if(nm)name=nm[1];
      src=URL.createObjectURL(blob);evLightbox.objUrl=src;
    }else{
      const base=url.split(/[?#]/)[0].split("/").pop();if(base)name=decodeURIComponent(base);
    }
  }catch(e){
    if(seq!==evLightbox.seq)return;
    evLightboxShell(`<p class="ev-lightbox-error">${esc(e.message||"Could not load this evidence file")}</p>`);
    return;
  }
  if(seq!==evLightbox.seq)return;
  const kind=evKind(mime,url);
  const body=kind==="image"?`<img src="${esc(src)}" alt="Evidence file ${evLightbox.idx+1}">`
    :kind==="video"?`<video src="${esc(src)}" controls autoplay playsinline></video>`
    :kind==="pdf"?`<iframe src="${esc(src)}" title="Evidence PDF preview"></iframe>`
    :`<div class="ev-lightbox-file">${icon("paperclip")}<p>Preview is not available for this file type.<br>Download it to view.</p></div>`;
  evLightboxShell(body,src,name);
}
async function downloadCsv(path,filename){
  const r=await api(path,{raw:true});const blob=await r.blob();
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

/* ---------- State: server data only, nothing invented ---------- */
const state={view:"home",sort:"hot",community:null,query:"",booted:false,
  communities:[],posts:[],missions:[],explore:null,leaderboard:[],
  me:null,joined:[],hubRequested:[],unread:{notifications:0,messages:0},
  feed:{hasMore:false,nextCursor:null,offset:0,loading:false,loaded:false,error:null},
  comments:{},openComments:{},savedPosts:null,profileUser:null,thread:null,
  missionFilter:{q:"",category:"",minReward:"",sort:""},missionsLoaded:false,missionsLoading:false,joinedMissionIds:[],liveMissions:[],pendingPost:null,
  bizTab:"dashboard",adminTab:"dashboard",cache:{},cacheErr:{},cacheAt:{},loading:{},
  following:[],requested:[],followerIds:[],tabs:{explore:"foryou",communities:"discover",saved:"all",ask:"recent",
  notifications:"all",mymissions:"all",leaderboard:"overall",search:"foryou",earn:"all",profile:"posts",userprofile:"posts"},
  commQuery:"",msgQuery:"",msgReply:null,msgAttach:null,msgDraft:"",exploreQuery:"",exploreSearch:null,followBackPrompt:null,search:null,savedPostIds:[],savedMissionIds:[],savedCommunitySlugs:[],
  homeStats:null,homePicks:null,homeSuggested:null,missionStats:null,walletTx:null};
/* Seed identity from the cached session so avatar/name never flash a
   wrong initial or a logged-out state while bootstrap/me are in flight. */
function normalizeCachedUser(c){
  if(!c||typeof c!=="object")return null;
  if(c.user&&typeof c.user==="object")return {...c,_cached:true};
  const name=c.name||((c.first_name||c.firstName||"")+" "+(c.last_name||c.lastName||"")).trim();
  if(!c.id&&!name&&!c.email)return null;
  return {user:{id:c.id||null,name,first_name:c.first_name||c.firstName||name.split(" ")[0]||"",
    last_name:c.last_name||c.lastName||"",email:c.email||"",city:c.city||"",role:c.role||"",
    avatar_url:c.avatar_url||c.profile_photo||c.profilePhoto||c.avatar||null},_cached:true};
}
if(signedIn()&&!state.me)state.me=normalizeCachedUser(cachedUser());
const identityUser=()=>state.me?.user||(state.me&&!state.me._cached?state.me:null)||normalizeCachedUser(cachedUser())?.user||null;
const identityName=()=>{const u=identityUser();return u?(u.name||((u.first_name||u.firstName||"")+" "+(u.last_name||u.lastName||"")).trim()):""};
const GRADS=["grad-a","grad-b","grad-c","grad-d","grad-e"];
const gradFor=s=>GRADS[[...String(s||"p")].reduce((a,c)=>a+c.charCodeAt(0),0)%GRADS.length];
const slugKey=v=>String(v??"").replace(/^[rh]\//i,"").trim().toLowerCase();
const commOf=p=>state.communities.find(c=>slugKey(c.slug)===slugKey(p.community||p.community_slug)||String(c.id)===String(p.community_id||p.community))||null;
const hubBySlug=slug=>state.communities.find(c=>slugKey(c.slug)===slugKey(slug))||null;
const myId=()=>state.me?.user?.id||state.me?.id||null;
function followStateOf(u){
  const id=String(u?.id||"");
  const st=u?.follow_status||u?.followStatus||null;
  if(st==="ACCEPTED"||u?.is_following||u?.following||state.following.map(String).includes(id))return "ACCEPTED";
  if(st==="PENDING"||state.requested.map(String).includes(id))return "PENDING";
  return null;
}
function followsMe(u){return !!(u?.follows_me||u?.followsMe||state.followerIds.map(String).includes(String(u?.id||"")))}
function followLabel(u){const s=followStateOf(u);return s==="ACCEPTED"?"Following":s==="PENDING"?"Requested":followsMe(u)?"Follow back":"Follow"}
function followBtn(u,cls="btn soft small"){
  if(!signedIn()||String(u.id)===String(myId()))return "";
  const s=followStateOf(u);
  return `<button class="${cls}${s?" is-follow-state":""}" data-follow="${u.id}" title="${s==="PENDING"?"Tap to cancel request":s==="ACCEPTED"?"Tap to unfollow":"Send follow request"}">${followLabel(u)}</button>`;
}

function hubJoinState(c){
  const slug=typeof c==="string"?c:c?.slug;
  if(state.joined.map(slugKey).includes(slugKey(slug))||c?.joined)return "MEMBER";
  if(state.hubRequested.map(slugKey).includes(slugKey(slug))||c?.requested)return "PENDING";
  return null;
}
function hubJoinBtn(c,cls="btn small"){
  const st=hubJoinState(c),slug=typeof c==="string"?c:c.slug;
  const label=st==="MEMBER"?"Joined":st==="PENDING"?"Requested":"Join";
  const title=st==="PENDING"?"Join request sent. Tap to cancel. The hub owner must accept before you can post."
    :st==="MEMBER"?"Tap to leave this hub":"Send a join request. The hub owner must accept before you can post.";
  return `<button class="${cls}${st?" soft":""}" data-join="${esc(slug)}" title="${title}">${label}</button>`;
}
function followBackPromptHtml(){
  const fp=state.followBackPrompt;if(!fp)return "";
  if(followStateOf({id:fp.id}))return "";
  return `<div class="card followback-prompt"><span class="live-ico">${icon("users")}</span>
    <div class="grow"><strong>${esc(fp.name||"They")} now follow${fp.name?"s":""} you</strong>
    <p class="meta">Follow back? They will need to accept your request.</p></div>
    ${followBtn({id:fp.id,follows_me:true},"btn small")}
    <button class="btn ghost small" data-followback-dismiss>Not now</button></div>`;
}
const isMine=p=>myId()&&String(p.author_id||p.user_id||p.authorId||"")===String(myId());
function authorName(p){return p.author_name||p.author||p.user_name||(p.user&&p.user.name)||"Member"}
function avatar(name,url,cls=""){
  const initial=esc(String(name||"P").trim()[0]?.toUpperCase()||"P");
  if(url)return `<span class="avatar ${gradFor(name)} ${cls}"><span class="avatar-initial" aria-hidden="true">${initial}</span><img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()"></span>`;
  return `<span class="avatar ${gradFor(name)} ${cls}">${initial}</span>`;
}
/* Own avatar (brand-lime-105): signed-in composers show the user's real
   profile photo, or their own initial — never the PULSE "P". The brand
   mark only appears when signed out. */
function myAvatar(cls=""){
  if(!signedIn())return avatar("PULSE",null,cls);
  const u=identityUser()||{};
  return avatar(identityName()||"You",u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar,cls);
}
const membersLabel=c=>Number((c?.members??c?.member_count)||0)>0?plural(c.members??c.member_count,"member"):"New hub";
const scoreLabel=v=>{const n=(v&&typeof v==="object")?v.score:v;return n===null||n===undefined||isNaN(Number(n))?"—":Number(n)>=300?num(n):"Building score"};
function googleBtn(cls=""){return `<button class="btn ghost google-btn ${cls}" data-google><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#8BB700" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.4 6.1 29.5 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.4 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C33.5 42.6 43.6 36.9 43.6 20.1z"/></svg><span class="google-label">Continue with Google</span></button>`}

/* Custom file dropzone: no native file picker anywhere on PULSE.
   Hidden input keeps the same name/accept; preview list + remove below. */
function fileSize(n){n=Number(n||0);return n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(1)+" MB"}
function fileDrop(name,accept,o={}){
  return `<div class="file-drop" data-file-drop data-max="${o.max||1}">
   <label class="file-drop-main"><span class="file-drop-ico">${icon(o.icon||"upload")}</span>
   <span class="file-drop-tx"><strong>${esc(o.title||"Drop file here or browse")}</strong><span>${esc(o.hint||"Tap to choose a file")}</span></span>
   <span class="file-drop-btn">Browse</span>
   <input class="file-drop-input" name="${name}" type="file" accept="${accept}"${o.multiple?" multiple":""}${o.required?' data-file-required="1"':""}></label>
   <div class="file-list" hidden></div></div>`;
}
function renderFileDrop(input){
  const box=input.closest("[data-file-drop]");if(!box)return;
  const list=box.querySelector(".file-list"),files=[...(input.files||[])];
  box.classList.toggle("has-files",files.length>0);
  list.hidden=!files.length;
  list.innerHTML=files.map((f,i)=>{
    const url=(f.type.startsWith("image/")||f.type.startsWith("video/"))?URL.createObjectURL(f):"";
    const thumb=f.type.startsWith("image/")?`<img src="${url}" alt="">`
      :f.type.startsWith("video/")?`<video src="${url}" muted playsinline preload="metadata"></video>`
      :`<span class="file-thumb-ico">${icon(f.type.includes("pdf")?"book":"paperclip")}</span>`;
    return `<div class="file-item"><span class="file-thumb">${thumb}</span>
     <span class="file-meta"><strong>${esc(f.name)}</strong><span>${fileSize(f.size)}${f.type?" · "+esc(f.type.split("/").pop().toUpperCase()):""}</span></span>
     <button type="button" class="file-remove" data-file-remove="${i}" aria-label="Remove ${esc(f.name)}">${icon("x")}</button></div>`;
  }).join("");
  const count=document.getElementById("uploadCount");
  if(input.name==="mediaFiles"&&count)count.textContent=files.length?files.length+" file"+(files.length>1?"s":"")+" selected":"";
}
function setDropFiles(input,files){
  const box=input.closest("[data-file-drop]"),max=Number(box?.dataset.max||1);
  const dt=new DataTransfer();
  [...files].slice(0,input.multiple?max:1).forEach(f=>dt.items.add(f));
  input.files=dt.files;renderFileDrop(input);
}
/* Custom PULSE confirm/prompt popup — no browser confirm/alert/prompt. */
function pulseConfirm(message,okText="Confirm",danger=false){
  return new Promise(resolve=>{
    const bd=document.createElement("div");bd.className="pulse-confirm-back";
    bd.innerHTML=`<div class="pulse-confirm" role="alertdialog" aria-modal="true" aria-label="Confirm">
      <span class="pulse-confirm-ic">${icon("shield")}</span><h3>Are you sure?</h3><p></p>
      <div class="pulse-confirm-actions"><button type="button" class="btn ghost" data-pc-cancel>Cancel</button>
      <button type="button" class="btn${danger?" danger":""}" data-pc-ok></button></div></div>`;
    bd.querySelector("p").textContent=message||"";
    bd.querySelector("[data-pc-ok]").textContent=okText;
    document.body.appendChild(bd);
    const done=v=>{document.removeEventListener("keydown",onKey,true);bd.remove();resolve(v)};
    const onKey=e=>{if(e.key==="Escape"){e.preventDefault();done(false)}};
    document.addEventListener("keydown",onKey,true);
    bd.addEventListener("click",e=>{if(e.target===bd)done(false)});
    bd.querySelector("[data-pc-cancel]").addEventListener("click",()=>done(false));
    bd.querySelector("[data-pc-ok]").addEventListener("click",()=>done(true));
    bd.querySelector("[data-pc-cancel]").focus();
  });
}
function pulsePrompt(message,placeholder=""){
  return new Promise(resolve=>{
    const bd=document.createElement("div");bd.className="pulse-confirm-back";
    bd.innerHTML=`<div class="pulse-confirm" role="dialog" aria-modal="true" aria-label="Input">
      <span class="pulse-confirm-ic">${icon("mail")}</span><h3></h3>
      <div class="field"><input type="email" autocomplete="email"></div>
      <div class="pulse-confirm-actions"><button type="button" class="btn ghost" data-pc-cancel>Cancel</button>
      <button type="button" class="btn" data-pc-ok>Send reset link</button></div></div>`;
    bd.querySelector("h3").textContent=message||"";
    const input=bd.querySelector("input");input.placeholder=placeholder;
    document.body.appendChild(bd);
    const done=v=>{document.removeEventListener("keydown",onKey,true);bd.remove();resolve(v)};
    const onKey=e=>{if(e.key==="Escape"){e.preventDefault();done(null)}if(e.key==="Enter"){e.preventDefault();done(input.value.trim()||null)}};
    document.addEventListener("keydown",onKey,true);
    bd.addEventListener("click",e=>{if(e.target===bd)done(null)});
    bd.querySelector("[data-pc-cancel]").addEventListener("click",()=>done(null));
    bd.querySelector("[data-pc-ok]").addEventListener("click",()=>done(input.value.trim()||null));
    input.focus();
  });
}
function toast(m,isError){const t=$("#toast");t.textContent=m;t.classList.toggle("toast-error",!!isError);t.classList.add("show");clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove("show"),isError?5200:3200)}
function head(eyebrow,title,sub){return `<div class="page-head"><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`}
function tabsHtml(group,items){return `<div class="sortbar feed-tabs tabs-scroll" role="tablist">${items.map(x=>
 `<button role="tab" aria-selected="${state.tabs[group]===x[0]}" class="${state.tabs[group]===x[0]?"active":""}" data-tab="${group}:${x[0]}">${x[1]}</button>`).join("")}</div>`}
function emptyState(title,sub,cta=""){return `<div class="card empty">${icon("compass")}<h3>${esc(title)}</h3><p>${esc(sub)}</p>${cta}</div>`}
/* Branded loader: logo-mark in a rotating black/lime pulse ring with
   swap arrows orbiting, animated Loading dots. No plain clock. */
function pulseLoader(label="Loading",cls=""){
  const text=String(label||"Loading").replace(/\.+$/,"");
  return `<div class="pulse-loader ${cls}" role="status" aria-live="polite" aria-label="${esc(text)}">
   <span class="pl-orbit" aria-hidden="true"><span class="pl-ring"></span>
   <svg class="pl-arrows" viewBox="0 0 100 100" fill="none"><path d="M78 30a34 34 0 0 0-56-6" stroke="#262626" stroke-width="7" stroke-linecap="round"/><path d="M22 70a34 34 0 0 0 56 6" stroke="#262626" stroke-width="7" stroke-linecap="round"/><path d="M84 18l-4 15-13-7z" fill="#262626"/><path d="M16 82l4-15 13 7z" fill="#262626"/></svg>
   <span class="pl-core"><img src="/pulse/logo-mark.png?v=brand-lime-105" alt=""></span>
   <span class="pl-dot"></span></span>
   <span class="pl-text">${esc(text)}<span class="pl-dots" aria-hidden="true"><i></i><i></i><i></i></span></span></div>`;
}
const skLine=(w="")=>`<span class="sk-line ${w}"></span>`;
function skeletonHtml(kind){
  if(kind==="profile")return `<div class="sk-card sk-profile"><span class="sk-cover"></span>
    <span class="sk-avatar lg"></span>${skLine("w40 center")}${skLine("w60 center")}
    <span class="sk-stats">${"<span class=\"sk-stat\"></span>".repeat(4)}</span></div>`;
  if(kind==="feed")return `<div class="sk-feed">${`<div class="sk-card sk-post">
    <span class="sk-head"><span class="sk-avatar"></span><span class="sk-lines">${skLine("w35")}${skLine("w20")}</span></span>
    ${skLine("w80")}${skLine("")}${skLine("w60")}<span class="sk-media"></span>
    <span class="sk-actions">${skLine("w15")}${skLine("w15")}${skLine("w15")}</span></div>`.repeat(2)}</div>`;
  if(kind==="stats")return `<span class="sk-stats-grid">${"<span class=\"sk-card sk-statcard\"></span>".repeat(4)}</span>
    <div class="sk-card sk-rows">${skLine("w50")}${skLine("")}${skLine("w70")}</div>`;
  return `<div class="sk-list">${`<div class="sk-card sk-row"><span class="sk-avatar"></span>
    <span class="sk-lines">${skLine("w45")}${skLine("w70")}</span><span class="sk-pill"></span></div>`.repeat(3)}</div>`;
}
function loadingState(label,kind="rows"){
  return `<div class="loading-wrap" aria-busy="true">${pulseLoader(label)}
   <div class="skel" aria-hidden="true">${skeletonHtml(kind)}</div></div>`;
}
function loadingKind(key){
  if(key==="me"||String(key).startsWith("user:"))return "profile";
  if(["wallet","gritscore","bizDash","bizBilling","meFull"].includes(key)||String(key).includes("mission"))return "stats";
  return "rows";
}
function statCard(ic,label,val,sub=""){const plain=s=>esc(String(s??"").replace(/<[^>]*>/g,""));return `<div class="stat"><div class="stat-top"><span class="stat-ico">${icon(ic)}</span><span class="stat-label" title="${plain(label)}">${label}</span></div><strong title="${plain(val)}">${val}</strong>${sub?`<small class="stat-sub" title="${plain(sub)}">${sub}</small>`:""}</div>`}
function needLogin(title){return `${head(title,"Sign in to continue","Your real PULSE data lives behind your Grit&Gigs account.")}<div class="card need-login"><img class="need-login-logo" src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE"><h3>Welcome to Grit&Gigs PULSE</h3><p>Log in or create a free account to earn from missions, message people and build your GritScore.</p><div class="need-login-actions"><button class="btn" data-auth="login">Log in</button><button class="btn soft" data-auth="signup">Create account</button>${googleBtn()}</div></div>`}
function requireAuth(){if(signedIn())return true;authModal("login");return false}
async function busy(btn,fn){if(btn){btn.disabled=true}try{return await fn()}finally{if(btn)btn.disabled=false}}
/* Cached loader: fetch once per key until invalidated; errors shown honestly. */
const loadSeq={};
function load(key,path,force=false){
  if(state.loading[key]&&!force)return;
  if(!force&&state.cacheErr[key]&&Date.now()-(state.cacheErrAt?.[key]||0)<15000)return;
  // Stale-while-revalidate: cached data renders instantly; refresh in the
  // background only when older than 60s (or forced).
  if(state.cache[key]!==undefined&&state.cache[key]!==null&&!force&&Date.now()-(state.cacheAt[key]||0)<60000)return;
  state.loading[key]=true;const seq=(loadSeq[key]=(loadSeq[key]||0)+1);
  api(path).then(d=>{if(seq!==loadSeq[key])return;state.cache[key]=d;state.cacheAt[key]=Date.now();delete state.cacheErr[key];if(key==="wallet")syncWalletSummary(d);if(key==="bizPlan"||key==="bizBilling")syncWalletBalance(d?.walletBalance);if(key==="me"&&d){const prev=state.me||{};state.me={...prev,...d,wallet:{...(prev.wallet||{}),...(d.wallet||{})},joined:prev.joined||d.joined,gritScore:d.gritScore??prev.gritScore};
      if(Number(d.wallet?.balance||0)>0||!prev.wallet)syncWalletBalance(d.wallet?.balance??d.balance);authPending=false;document.body.classList.remove("auth-pending");
      if(d.unreadNotifications!==undefined)state.unread.notifications=Number(d.unreadNotifications);
      if(d.unreadMessages!==undefined)state.unread.messages=Number(d.unreadMessages);renderChrome()}
      if(key==="leaderboard:overall")state.leaderboard=asList(d)})
    .catch(e=>{if(seq!==loadSeq[key])return;state.cacheErr[key]=e.message;(state.cacheErrAt??={})[key]=Date.now();if(state.cache[key]===undefined)state.cache[key]=null})
    .finally(()=>{if(seq!==loadSeq[key])return;state.loading[key]=false;
      if(["bizPlan","bizBilling","wallet"].includes(key))syncCampaignBudget(document.getElementById("campaignForm"));
      render({background:true})});
}
function invalidate(...keys){keys.forEach(k=>{delete state.cache[k];delete state.cacheErr[k];delete state.cacheAt[k];if(state.cacheErrAt)delete state.cacheErrAt[k]})}
function invalidatePrefix(prefix){Object.keys(state.cache).concat(Object.keys(state.cacheErr)).forEach(k=>{if(k.startsWith(prefix)){delete state.cache[k];delete state.cacheErr[k]}})}
const isPostSaved=p=>!!(p&&(p.saved_by_me??p.savedByMe??p.is_saved))||state.savedPostIds.map(String).includes(String(p?.id));
function syncPostSavedState(id,saved){
  state.savedPostIds=saved?[...new Set([...state.savedPostIds.map(String),String(id)])]
    :state.savedPostIds.filter(x=>String(x)!==String(id));
  const seen=new Set(),walk=v=>{
    if(!v||typeof v!=="object"||seen.has(v))return;seen.add(v);
    if(!Array.isArray(v)&&String(v.id)===String(id)&&v.title!==undefined){
      v.saved_by_me=saved;v.savedByMe=saved;v.is_saved=saved;
    }
    Object.values(v).forEach(walk);
  };
  walk(state.posts);walk(state.explore);walk(state.cache);walk(state.savedPosts);
}
const isMissionSaved=m=>!!(m&&(m.saved_by_me||m.saved))||state.savedMissionIds.map(String).includes(String(m?.id));
const isCommunitySaved=c=>!!(c&&c.saved)||state.savedCommunitySlugs.includes(c?.slug);
function saveBtn(kind,id,saved,label){return `<button class="btn ${saved?"":"ghost"} small save-toggle ${saved?"saved":""}" data-save-${kind}="${esc(id)}" aria-pressed="${!!saved}">${icon("bookmark")} ${saved?"Saved":label}</button>`}
function cacheView(key,label){
  if(state.cache[key]===undefined)return loadingState(label,loadingKind(key));
  if(state.cache[key]===null)return emptyState("Could not load",state.cacheErr[key]||"Please try again.",`<button class="btn soft" data-retry="${key}">Try again</button>`);
  return null;
}
const asList=d=>Array.isArray(d)?d:(d?.items||d?.results||d?.rows||[]);

/* ---------- Posts ---------- */
function pollHtml(p){
  const opts=p.poll_options||p.pollOptions||p.poll?.options||null;
  if(!opts||!opts.length)return"";
  const votes=p.poll_votes||p.pollVotes||p.poll?.votes||opts.map(o=>o.votes||0);
  const mine=p.my_poll_vote??p.myPollVote??p.poll?.myVote??null;
  const total=votes.reduce((a,b)=>a+Number(b||0),0);
  return `<div class="poll">${opts.map((o,i)=>{
    const label=typeof o==="string"?o:(o.text||o.label||"Option "+(i+1));
    const v=Number((typeof o==="object"?o.votes:votes[i])||0);
    const pct=total?Math.round(v/total*100):0;
    return `<button data-poll-vote="${p.id}:${i}" class="${mine===i?"voted":""}" aria-pressed="${mine===i}"><i style="transform:scaleX(${mine===null||mine===undefined?0:pct/100})"></i><span>${esc(label)}${mine===i?` <em class="poll-yours">${icon("check")} Your vote</em>`:""}<b>${mine===null||mine===undefined?"":pct+"% · "+num(v)}</b></span></button>`;
  }).join("")}<p class="meta">${plural(total,"vote")}</p></div>`;
}
function mediaHtml(p){
  const media=p.media||p.media_urls||(p.media_url?[p.media_url]:[]);
  const list=(Array.isArray(media)?media:[media]).map(m=>typeof m==="string"?{url:m}:m).filter(m=>m&&m.url);
  if(!list.length)return"";
  return list.map(m=>{
    const isVideo=m.type==="video"||m.kind==="video"||/\.(mp4|webm|mov)(\?|$)/i.test(m.url);
    return isVideo?`<div class="media-real"><video src="${esc(m.url)}" controls preload="metadata" playsinline></video></div>`
      :`<div class="media-real" data-media="${p.id}"><img src="${esc(m.url)}" alt="Post image" loading="lazy"><div class="heart-pop">${icon("heart")}</div></div>`;
  }).join("");
}
function commentRow(c,postId=null,reply=false){
  const name=c.author_name||c.author||c.user_name||"Member";
  const uid=c.author_id||c.user_id;
  return `<div class="comment-row${reply?" comment-reply":""}">${avatar(name,c.author_avatar||c.avatar_url,"sm")}<div class="grow"><p><strong>${uid?`<button class="namelink" data-user="${uid}">${esc(name)}</button>`:esc(name)}</strong> ${linkify(c.content||c.body||c.text||"")}</p>
  <div class="comment-meta"><span>${timeAgo(c.created_at)}</span>${Number(c.likes||0)?`<span>${num(c.likes)} likes</span>`:""}${postId?`<button class="linkbtn" data-comment-reply="${postId}:${c.id}:${esc(name)}">Reply</button>`:""}</div></div>
  ${postId?`<button class="comment-like${c.liked_by_me?" liked":""}" data-comment-like="${postId}:${c.id}" aria-label="Like comment" aria-pressed="${!!c.liked_by_me}">${icon("heart")}</button>`:""}</div>`;
}
let commentModalPost=null,commentReplyTo=null;
function commentsModal(id){
  commentModalPost=id;const p=findPost(id);const rows=state.comments[id];
  const roots=Array.isArray(rows)?rows.filter(c=>!c.parent_id):[];
  const kids=pid=>rows.filter(c=>String(c.parent_id)===String(pid));
  const body=rows===undefined?`<div class="pad-x">${pulseLoader("Loading comments","pl-small pl-left")}</div>`
    :rows===null?`<p class="meta pad-x">Comments could not load. <button class="linkbtn" data-reload-comments="${id}">Retry</button></p>`
    :roots.length?roots.map(c=>commentRow(c,id)+kids(c.id).map(r=>commentRow(r,id,true)).join("")).join("")
    :`<p class="meta pad-x">No comments yet. Start the conversation.</p>`;
  const cslug=p?.community;const joined=cslug&&state.joined.includes(cslug);
  modal(`${modalHead("Comments",p?.title||"Post comments")}
   <div class="comments-modal-list">${body}</div>
   ${commentReplyTo?`<div class="msg-reply-bar"><span class="grow"><strong>Replying to ${esc(commentReplyTo.name)}</strong></span><button type="button" class="iconbtn" data-comment-reply-cancel aria-label="Cancel reply">${icon("x")}</button></div>`:""}
   ${signedIn()&&(!cslug||joined)?`<form class="comment-form comments-modal-form" data-comment-form="${id}">${myAvatar("sm")}<input name="text" placeholder="${commentReplyTo?"Reply to "+esc(commentReplyTo.name)+"...":"Add a comment..."}" aria-label="Add a comment" required maxlength="2000" autofocus><button class="linkbtn">Post</button></form>`
   :`<div class="comment-form comment-login">${myAvatar("sm")}<button class="composer-input" ${signedIn()?`data-join="${esc(cslug)}"`:'data-auth="login"'}>${signedIn()?"Join h/"+esc(cslug)+" to comment":"Log in to comment"}</button></div>`}`,"modal-comments");
  if(rows===undefined)fetchComments(id).then(()=>{if(commentModalPost===id)commentsModal(id)});
}
function postCard(p){
  const c=commOf(p);
  const cname=c?String(c.name||"").replace(/^r\//,"h/"):(p.community?"h/"+String(p.community).replace(/^[rh]\//,""):"PULSE");
  const cslug=c?c.slug:p.community;
  const liked=!!(p.liked_by_me??p.likedByMe),saved=isPostSaved(p);
  const vote=p.my_vote||0,author=authorName(p),aid=p.author_id||p.user_id||p.authorId;
  const open=!!state.openComments[p.id],comments=state.comments[p.id];
  const joined=cslug&&state.joined.includes(cslug);
  return `<article class="post" data-post="${p.id}">
  <div class="post-head">${avatar(c?c.title:author,c?.avatar_url||p.author_avatar)}
   <div class="who"><div class="community-line">${cslug?`<button data-community="${esc(cslug)}">${esc(cname)}</button>`:`<span>${esc(cname)}</span>`}<span class="flair">${esc(p.kind==="QUESTION"?"Question":(p.flair||"Post"))}</span></div>
   <div class="meta">${aid?`<button class="namelink" data-user="${aid}">u/${esc(author)}</button>`:"u/"+esc(author)}${p.author_verified||p.verified?` <span class="verified" title="Verified">${icon("check")}</span>`:""} · ${timeAgo(p.created_at)}${p.edited_at?" · edited":""}</div></div>
   ${cslug&&signedIn()?hubJoinBtn(c||cslug):""}
   <div class="menu-wrap"><button class="iconbtn" data-menu="${p.id}" aria-label="Post options" aria-haspopup="true">${icon("more")}</button>
   <div class="menu" id="menu-${p.id}" hidden>
     ${isMine(p)?`<button data-edit-post="${p.id}">${icon("edit")} Edit post</button><button data-delete-post="${p.id}">${icon("trash")} Delete post</button>`:""}
     ${aid&&!isMine(p)?`<button data-user="${aid}">${icon("user")} View author</button><button data-follow="${aid}">${icon("users")} ${followLabel({id:aid,follow_status:p.author_follow_status,follows_me:p.author_follows_me})==="Follow"?"Follow author":followLabel({id:aid,follow_status:p.author_follow_status,follows_me:p.author_follows_me})+" author"}</button>`:""}
     <button class="${saved?"saved":""}" data-save="${p.id}" aria-pressed="${saved}">${icon("bookmark")} ${saved?"Remove from saved":"Save post"}</button>
     ${!isMine(p)?`<button data-report="post:${p.id}">${icon("flag")} Report post</button>`:""}
   </div></div></div>
  <div class="post-body"><h2>${linkify(p.title)}</h2>${p.body?`<p>${linkify(p.body)}</p>`:""}${pollHtml(p)}</div>
  ${mediaHtml(p)}
  <div class="post-actions">
   <button class="act ${liked?"liked":""}" data-like="${p.id}" aria-label="Like">${icon("thumb")}<span>${num(p.likes??p.like_count??0)}</span></button>
   <button class="act" data-toggle-comments="${p.id}" aria-label="Comments">${icon("comment")}<span>${num(p.comment_count??p.comments_count??0)}</span></button>
   <button class="act" data-share="${p.id}">${icon("share")}<span>Share</span></button>
   <button class="act ${saved?"saved":""}" data-save="${p.id}" aria-pressed="${saved}" aria-label="${saved?"Saved. Tap to remove from saved":"Save post"}" title="${saved?"Saved":"Save"}">${icon("bookmark")}<span>${saved?"Saved":"Save"}</span></button>
   <span class="vote"><button class="up ${vote===1?"on":""}" data-vote="${p.id}:1" aria-label="Upvote">${icon("up")}</button><strong>${num(p.votes??p.vote_count??0)}</strong><button class="down ${vote===-1?"on":""}" data-vote="${p.id}:-1" aria-label="Downvote">${icon("down")}</button></span>
   <span class="spacer"></span></div>
  ${(()=>{const prev=(Array.isArray(comments)?comments.filter(c=>!c.parent_id).slice(-2):asList(p.top_comments));const total=Number(p.comment_count??p.comments_count??prev.length);
    return `${prev.length?`<div class="comment-list comment-preview">${prev.map(c=>commentRow(c)).join("")}</div>`:""}
    ${total>2?`<button class="comments-link" data-toggle-comments="${p.id}">View all ${plural(total,"comment")}</button>`:total?`<button class="comments-link" data-toggle-comments="${p.id}">View comments</button>`:""}`})()}
  ${signedIn()&&(!cslug||joined)?`<form class="comment-form" data-comment-form="${p.id}">${myAvatar("sm")}<input name="text" placeholder="Add a comment..." aria-label="Add a comment" required maxlength="500"><button class="linkbtn">Post</button></form>`
  :`<div class="comment-form comment-login">${myAvatar("sm")}<button class="composer-input" ${signedIn()?`data-join="${esc(cslug)}"`:'data-auth="login"'}>${signedIn()?"Join h/"+esc(cslug)+" to comment":"Log in to comment"}</button></div>`}
 </article>`;
}
function findPost(id){
  const pools=[state.posts,asList(state.explore?.posts),asList(state.explore?.trendingPosts)];
  Object.values(state.cache).forEach(v=>{if(v&&Array.isArray(v.posts))pools.push(v.posts);if(Array.isArray(v))pools.push(v)});
  for(const pool of pools){const hit=pool.find(p=>p&&String(p.id)===String(id)&&p.title!==undefined);if(hit)return hit}
  return null;
}
async function fetchComments(id){
  try{const d=await api(`/pulse/posts/${id}/comments`);state.comments[id]=asList(d)}
  catch(e){state.comments[id]=null;toast(e.message)}
  render({background:true});
}
function feedList(){
  const comm=state.community?hubBySlug(state.community):null;
  let list=state.community?state.posts.filter(p=>[p.community,p.community_slug].map(slugKey).includes(slugKey(state.community))||(comm&&String(p.community_id||"")===String(comm.id||"\0"))):[...state.posts];
  list=dedupeBy(list,p=>p.id);
  if(state.sort==="top")list.sort((a,b)=>((b.likes||0)+(b.votes||0)*2+(b.comment_count||0)*3)-((a.likes||0)+(a.votes||0)*2+(a.comment_count||0)*3));
  if(state.sort==="following"&&!state.community)list=list.filter(p=>state.joined.map(slugKey).includes(slugKey(p.community||p.community_slug))||state.following.map(String).includes(String(p.author_id||p.user_id)));
  return list;
}
function stories(){
  const items=asList(state.explore?.stories).slice(0,10);
  if(items.length)return `<div class="stories">${items.map(x=>{
    const label=x.type==="MISSION"?"Mission":x.type==="APPROVED"?"Approved":"Post";
    const act=x.type==="MISSION"||x.type==="APPROVED"?'data-go="earn"':`data-open-post="${x.id}"`;
    return `<button class="story" ${act}><span class="ring">${avatar(x.subtitle||label,null)}</span><span class="story-name">${esc(x.subtitle||label)}</span><span class="meta">${label}</span></button>`;
  }).join("")}</div>`;
  if(!state.communities.length)return"";
  return `<div class="stories">${state.communities.slice(0,10).map(c=>`<button class="story" data-community="${esc(c.slug)}"><span class="ring">${avatar(c.title,c.avatar_url)}</span><span class="story-name">${esc(c.title)}</span></button>`).join("")}</div>`;
}
function sortbar(){return `<div class="sortbar feed-tabs">${[["hot","For You",""],["following","Following",""],["communities","Hubs",""],["top","Trending","flame"]].map(x=>x[0]==="communities"
 ?`<button data-go="communities">${x[1]}</button>`
 :`<button class="${state.sort===x[0]?"active":""}" data-sort="${x[0]}">${x[2]?icon(x[2]):""}${x[1]}</button>`).join("")}</div>`}
const HERO_SLIDES=[
 {eyebrow:"Hubs · Paid missions",title:'Connecting Businesses.<br><span>Empowering People.</span>',copy:"Businesses get real answers through paid missions. People join hubs, complete missions and earn.",cta:"Join Hubs",go:"communities",ghost:"Explore",ghostGo:"explore",chips:["users","message","compass"]},
 {eyebrow:"Earn missions",title:'Real tasks.<br><span>Real earnings.</span>',copy:"Complete paid real-world missions, submit evidence and get paid after approval.",cta:"Explore Missions",go:"earn",ghost:"My Missions",ghostGo:"mymissions",chips:["briefcase","zap","wallet"]},
 {eyebrow:"GritScore proof",title:'Proof,<br><span>not claims.</span>',copy:"Your GritScore is strict: only verified approved missions raise it. Posts and likes alone earn nothing.",cta:"View GritScore",go:"gritscore",ghost:"Leaderboard",ghostGo:"leaderboard",chips:["shield","chart","trophy"]}];
function heroHtml(){
 const slides=HERO_SLIDES.map((x,i)=>`<article class="hero-slide" data-hero-slide="${i}" aria-roledescription="slide" aria-label="${i+1} of ${HERO_SLIDES.length}: ${x.eyebrow}">
  <div class="hero-copy"><div class="hero-eyebrow">Grit&amp;Gigs PULSE &middot; ${x.eyebrow}</div><h1>${x.title}</h1>
  <p>${x.copy}</p>
  <div class="hero-btns"><button class="btn" data-go="${x.go}">${x.cta} <span aria-hidden="true">&rarr;</span></button>
  <button class="btn hero-ghost" data-go="${x.ghostGo}">${x.ghost}</button>${i===0&&!signedIn()?googleBtn("hero-google"):""}</div></div>
  <div class="hero-art" aria-hidden="true"><span class="float-chip fc1">${icon(x.chips[0])}</span><span class="float-chip fc2">${icon(x.chips[1])}</span><span class="float-chip fc3">${icon(x.chips[2])}</span>
  <img src="/pulse/logo-mark.png?v=brand-lime-105" alt="" class="hero-mark" draggable="false"></div></article>`).join("");
 return `<section class="hero hero-carousel" id="heroCarousel" aria-roledescription="carousel" aria-label="PULSE highlights" tabindex="0">
  <div class="hero-viewport"><div class="hero-track">${slides}</div></div>
  <div class="hero-dots" role="tablist" aria-label="Choose slide">${HERO_SLIDES.map((x,i)=>`<button type="button" class="hero-dot${i===0?" on":""}" data-hero-dot="${i}" aria-label="Slide ${i+1}: ${x.eyebrow}" aria-current="${i===0}"><i></i></button>`).join("")}</div>
 </section>`;
}
let heroIdx=0,heroTimer=null,heroPaused=false;
function setHero(i){
 const root=$("#heroCarousel");if(!root)return;
 heroIdx=(i+HERO_SLIDES.length)%HERO_SLIDES.length;
 const track=root.querySelector(".hero-track");
 track.style.transform=`translateX(${-heroIdx*100}%)`;
 root.querySelectorAll("[data-hero-slide]").forEach((el,j)=>{
   el.setAttribute("aria-hidden",String(j!==heroIdx));
   if("inert" in el)el.inert=j!==heroIdx;});
 root.querySelectorAll("[data-hero-dot]").forEach((el,j)=>{
   el.classList.toggle("on",j===heroIdx);el.setAttribute("aria-current",String(j===heroIdx));});
}
function heroAuto(){
 clearInterval(heroTimer);heroTimer=null;
 if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 heroTimer=setInterval(()=>{if(!heroPaused&&document.visibilityState==="visible")setHero(heroIdx+1)},5000);
}
function initHeroCarousel(){
 clearInterval(heroTimer);heroTimer=null;heroPaused=false;
 const root=$("#heroCarousel");if(!root)return;
 const track=root.querySelector(".hero-track"),view=root.querySelector(".hero-viewport");
 setHero(heroIdx);heroAuto();
 root.querySelectorAll("[data-hero-dot]").forEach(d=>d.addEventListener("click",()=>{setHero(Number(d.dataset.heroDot));heroAuto()}));
 root.addEventListener("mouseenter",()=>heroPaused=true);
 root.addEventListener("mouseleave",()=>heroPaused=false);
 root.addEventListener("focusin",()=>heroPaused=true);
 root.addEventListener("focusout",()=>heroPaused=false);
 root.addEventListener("keydown",e=>{
   if(e.key==="ArrowRight"){e.preventDefault();setHero(heroIdx+1);heroAuto()}
   if(e.key==="ArrowLeft"){e.preventDefault();setHero(heroIdx-1);heroAuto()}});
 let startX=0,dx=0,dragging=false,moved=false;
 view.addEventListener("pointerdown",e=>{
   if(e.button!==undefined&&e.button!==0)return;
   startX=e.clientX;dx=0;dragging=true;moved=false;heroPaused=true;
   track.classList.add("dragging");
   try{view.setPointerCapture(e.pointerId)}catch(err){}});
 view.addEventListener("pointermove",e=>{
   if(!dragging)return;dx=e.clientX-startX;
   if(Math.abs(dx)>8)moved=true;
   if(moved)track.style.transform=`translateX(calc(${-heroIdx*100}% + ${dx}px))`;});
 const endDrag=()=>{
   if(!dragging)return;dragging=false;track.classList.remove("dragging");
   const w=view.clientWidth||320,threshold=Math.min(70,w*0.18);
   if(dx<=-threshold)setHero(heroIdx+1);
   else if(dx>=threshold)setHero(heroIdx-1);
   else setHero(heroIdx);
   dx=0;heroPaused=false;heroAuto();
   if(moved)setTimeout(()=>moved=false,0);};
 view.addEventListener("pointerup",endDrag);
 view.addEventListener("pointercancel",endDrag);
 view.addEventListener("click",e=>{if(moved){e.preventDefault();e.stopPropagation()}},true);
}
function composerHtml(){
 const u=identityUser()||{};
 const name=signedIn()?(identityName()||"You"):"PULSE";
 const hub=state.community?hubBySlug(state.community):null;
 const hubState=hub?hubJoinState(hub):null;
 const canPost=state.community?!!hub&&hubState==="MEMBER":true;
 const act=!signedIn()?'data-auth="login"':canPost?'data-go="create"':hub?`data-join="${esc(hub.slug)}"`:'data-go="communities"';
 return `<section class="composer"><div class="composer-top">${avatar(name,signedIn()?(u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar):null)}
 <button class="composer-input" ${act}>${!signedIn()?"Log in to post in a hub":state.community&&!hub?"Loading hub…":hub&&!canPost?(hubState==="PENDING"?"Join request sent — owner must accept before you post":"Join h/"+esc(hub.slug)+" to post here"):hub?"Share with h/"+esc(hub.slug)+"...":"What's happening in your hub?"}</button></div>
 <div class="composer-actions">
  <button ${act}>${icon("camera")} Photo</button><button ${act}>${icon("video")} Video</button>
  <button ${act}>${icon("poll")} Poll</button><button ${signedIn()?'data-go="ask"':'data-auth="login"'}>${icon("help")} Question</button>
  <span class="spacer"></span><button class="btn composer-post" ${act}>${!signedIn()?"Log in":canPost?"Post":!hub?"Browse hubs":hubState==="PENDING"?"Requested":"Request to join"}</button></div>
 ${hub&&signedIn()&&!canPost?`<p class="meta composer-login-note">Only accepted members can post in h/${esc(hub.slug)}.</p>`:""}
 ${signedIn()?"":`<p class="meta composer-login-note">Posting, commenting and earning need a free account. <button class="linkbtn" data-auth="signup">Create account</button></p>`}</section>`;
}
function homeStatsHtml(){
 const st=state.homeStats;
 if(!st)return"";
 return `<div class="stats-grid home-stats" aria-label="Your PULSE numbers">
  ${statCard("briefcase","Open missions",num(st.openMissions),"Live paid missions")}
  ${statCard("users","Hubs joined",st.communitiesJoined===null||st.communitiesJoined===undefined?"—":num(st.communitiesJoined),signedIn()?"Your hubs":"Log in to join")}
  ${statCard("wallet","Mission earnings",totalEarnedValue()===null?"—":rs(totalEarnedValue()),signedIn()?"Approved missions only":"Log in to earn")}
  ${statCard("shield","GritScore",signedIn()?gritScoreDisplay(st.gritScore??gritScoreValue(state.me)):"—",signedIn()?"Proof from real activity":"Log in for your score")}
 </div>`;
}
function mobileHomeHtml(){
 const comms=(state.homeSuggested?.length?state.homeSuggested:state.communities).slice(0,3);
 const miss=availableMissions(state.homePicks?.length?state.homePicks:state.missions).slice(0,3);
 return `<nav class="shortcuts" aria-label="Shortcuts">
  ${[["communities","Hubs","users"],["earn","Earn","zap"],["wallet","Wallet","wallet"],["gritscore","GritScore","chart"]].map(x=>`<button data-go="${x[0]}">${icon(x[2])}<span>${x[1]}</span></button>`).join("")}</nav>
 ${comms.length?`<section class="mobile-sec"><div class="sec-head"><h2>Trending Hubs</h2><button class="linkbtn" data-go="communities">See All</button></div>
  <div class="trend-row">${comms.map(c=>`<button class="trend-card" data-community="${esc(c.slug)}"><span class="trend-art${c.banner_url?" has-banner":""}">${c.banner_url?`<img class="trend-banner-img" src="${esc(c.banner_url)}" alt="">`:""}${avatar(c.title,c.avatar_url,"lg")}</span><strong>${esc(c.title)}</strong><span>${icon("users")} ${membersLabel(c)}</span></button>`).join("")}</div></section>`:""}
 ${miss.length?`<section class="mobile-sec"><div class="sec-head"><h2>Active Missions</h2><button class="linkbtn" data-go="earn">See All</button></div>
  ${miss.map(m=>`<button class="active-mission" data-mission="${m.id}"><span class="am-icon">${icon("zap")}</span><span class="grow"><strong>${esc(m.title)}</strong><span>${esc(m.place)} &middot; ${rs(m.reward)}${m.slots?" &middot; "+esc(m.slots):""}</span></span><span class="am-chev">&rsaquo;</span></button>`).join("")}</section>`:""}`;
}
function viewHome(){
  const list=feedList();
  const comm=state.community?state.communities.find(c=>String(c.slug).toLowerCase()===String(state.community).toLowerCase()):null;
  if(state.community&&!comm)ensureHubLoaded(state.community);
  const banner=comm?communityBanner(comm):state.community?`<div class="card comm-banner comm-missing"><div class="grow"><p class="hub-handle">h/${esc(state.community)}</p><h2>${state.hubLoadError?"Hub not found":"Loading hub…"}</h2><p>${state.hubLoadError?"This hub does not exist or was removed.":"One moment — loading this hub."}</p><div class="chips"><button class="btn small" data-go="communities">Browse hubs</button></div></div></div>`:"";
  const top=state.community?banner+composerHtml():`${heroHtml()}${homeStatsHtml()}${mobileHomeHtml()}${composerHtml()}`;
  if(!state.feed.loaded&&!list.length)return `${top}${sortbar()}${loadingState("Loading the real PULSE feed","feed")}`;
  const body=list.length?list.map(postCard).join("")
    :emptyState(state.community?"No posts here yet":"No posts yet",
      state.sort==="following"?"Posts from hubs you joined and people you follow will appear here. Join a hub to fill this feed.":signedIn()?"Be the first to share something useful.":"Real posts from the hub will appear here. Log in to post the first one.",
      signedIn()?`<button class="btn" data-go="create">Create post</button>`:`<button class="btn" data-auth="signup">Create free account</button> <button class="btn soft" data-auth="login">Log in</button>`);
  const more=state.feed.hasMore?`<div class="loadmore"><button class="btn ghost" data-load-more ${state.feed.loading?"disabled":""}>${state.feed.loading?`Loading<span class="pl-dots" aria-hidden="true"><i></i><i></i><i></i></span>`:"Load more posts"}</button></div>`:"";
  const pickRows=availableMissions(state.homePicks?.length?state.homePicks:state.missions);
  const picks=!comm&&pickRows.length?`<h3 class="section-title">Mission picks for you</h3><div class="list">${pickRows.slice(0,3).map(missionCard).join("")}</div>
  <div class="toolbar" style="margin-top:12px"><button class="btn soft small" data-go="earn">View all missions</button></div>`:"";
  const err=state.feed.error&&list.length?`<div class="card"><p>${esc(state.feed.error)}</p><button class="btn soft small" data-load-more>Try again</button></div>`:"";
  return `${top}${sortbar()}<h3 class="section-title">Hub feed</h3><div class="feed">${body}</div>${err}${more}${picks}`;
}
function communityBanner(raw){
  const c=normCommunity(raw);
  const joined=hubJoinState(c)==="MEMBER";
  const owner=myId()&&String(raw.owner_id||raw.creator_id||raw.created_by||c.creator_id||"")===String(myId());
  const visiblePosts=null;
  const postCount=visiblePosts!==null?visiblePosts:(c.posts!==undefined?c.posts:feedList().length);
  return `<div class="card comm-banner${c.banner_url?" has-hub-banner":""}">${c.banner_url?`<img class="hub-banner-img" src="${esc(c.banner_url)}" alt="">`:""}<div class="comm-banner-main">${avatar(c.title,c.avatar_url,"lg hub-banner-avatar")}<div class="grow"><p class="hub-handle">h/${esc(c.slug)}</p><h2>${esc(c.title||c.name)}</h2>${c.description?`<p>${linkify(c.description)}</p>`:""}
  <div class="chips"><span class="chip">${membersLabel(c)}</span><span class="chip">${plural(postCount,"post")}</span>${c.city?`<span class="chip">${icon("pin")} ${esc(c.city)}</span>`:""}${c.category?`<span class="chip">${esc(c.category)}</span>`:""}${owner?`<span class="chip chip-joined">${icon("check")} Owner</span>`:joined?`<span class="chip chip-joined">${icon("check")} Joined</span>`:""}</div></div>
  <div class="hub-actions">${signedIn()?`${owner?"":hubJoinBtn(c)}
  ${saveBtn("community",c.slug,isCommunitySaved(c),"Save hub")}
  ${joined&&!owner?`<button class="btn ghost small" data-leave-community="${esc(c.id||c.slug)}">Leave</button>`:""}
  ${owner?`<button class="btn ghost small" data-edit-community="${esc(c.id||c.slug)}">Edit</button><button class="btn ghost small" data-delete-community="${esc(c.id||c.slug)}">Delete</button>`:""}
  <button class="btn ghost small" data-report="community:${esc(c.id||c.slug)}">Report</button>`:`<button class="btn small" data-auth="login">Log in to join</button>`}</div></div></div>`;
}
let feedSeq=0;
async function loadFeed(reset=false){
  if(state.feed.loading&&!reset)return;
  const seq=++feedSeq;state.feed.loading=true;
  const limit=20;
  const params=new URLSearchParams({limit:String(limit),sort:state.community&&["following","unanswered"].includes(state.sort)?"hot":state.sort});
  if(state.community)params.set("community",state.community);
  if(!reset&&state.feed.nextCursor)params.set("cursor",state.feed.nextCursor);
  else if(!reset)params.set("offset",String(state.feed.offset));
  try{
    const d=await api("/pulse/posts?"+params.toString());
    if(seq!==feedSeq)return;
    /* Feed API returns {posts,hasMore,nextCursor}; reading the wrapper as a
       list gave [] and wiped bootstrap posts on refresh (brand-lime-115). */
    const rows=asList(d?.posts||d);
    if(reset||!state.feed.loaded)state.posts=rows;
    else{const seen=new Set(state.posts.map(p=>String(p.id)));state.posts=[...state.posts,...rows.filter(p=>!seen.has(String(p.id)))]}
    state.feed.offset=state.posts.length;
    state.feed.nextCursor=d?.nextCursor??d?.next_cursor??null;
    state.feed.hasMore=d?.hasMore??d?.has_more??(rows.length>=limit);
    state.feed.error=null;
  }catch(e){
    if(seq!==feedSeq)return;
    /* Bootstrap posts stay visible; pagination failure is reported, not hidden. */
    state.feed.error="More posts could not load: "+e.message;
    if(reset&&!state.posts.length)state.feed.error=e.message;
    state.feed.hasMore=false;
  }
  if(seq!==feedSeq)return;
  state.feed.loading=false;state.feed.loaded=true;render({background:true});tryPendingPost(true);
}

/* ---------- Explore, hubs, saved, ask ---------- */
function viewExplore(){
  loadExplore(state.tabs.explore);
  const ex=state.explore||{};
  const posts=asList(ex.trendingPosts||ex.posts).length?asList(ex.trendingPosts||ex.posts):state.posts;
  const comms=asList(ex.communities).length?asList(ex.communities):state.communities;
  const miss=availableMissions(asList(ex.missions).length?asList(ex.missions):state.missions);
  const users=dedupePeople(asList(ex.people).length?asList(ex.people):state.leaderboard).filter(u=>!myId()||String(u.id)!==String(myId()));
  const tab=state.tabs.explore;
  const tabs=tabsHtml("explore",[["foryou","For you"],["posts","Posts"],["people","People"],["communities","h/Hubs"],["missions","Missions"]]);
  const searchBox=`<label class="searchbox explore-search">${icon("search")}<input id="exploreSearch" type="search" value="${esc(state.exploreQuery)}" placeholder="Search people, hubs, missions, posts..." aria-label="Search Explore" autocomplete="off"></label>`;
  if(state.exploreQuery.trim().length>=2)
    return `${head("Explore","Discover what is real","Trending posts, hubs and paid missions from the live platform.")}${tabs}${searchBox}<div id="exploreResults">${exploreSearchBody(tab)}</div>`;
  if(!posts.length&&!comms.length&&!miss.length&&!users.length)
    return `${head("Explore","Discover what is real","Trending posts, hubs and paid missions.")}${tabs}${searchBox}<div id="exploreResults">${state.explore===null?loadingState("Loading explore","feed"):emptyState("Nothing to explore yet","Hubs, posts and missions will appear here as people join.",signedIn()?`<button class="btn" data-go="create">Create the first post</button>`:`<button class="btn" data-auth="signup">Create free account</button>`)}</div>`;
  const tiles=posts.slice(0,9).map((p,i)=>{
    const img=(Array.isArray(p.media)?p.media[0]:null);
    const url=typeof img==="string"?img:img?.url;
    return `<button class="tile ${GRADS[i%GRADS.length].replace("grad","media")}" data-open-post="${p.id}">${url?`<img src="${esc(url)}" alt="" loading="lazy">`:""}<small>${esc(String(commOf(p)?.name||"").replace(/^r\//,"h/")||("h/"+(p.community||"pulse")))}</small><strong>${esc(p.title)}</strong></button>`;
  }).join("");
  const sec={
    posts:posts.length?`<h3 class="section-title">Trending discussions</h3><div class="feed">${posts.map(postCard).join("")}</div>`:emptyState("No posts yet","Trending posts will appear here."),
    people:users.length?`<h3 class="section-title">People to follow</h3><div class="list">${users.slice(0,12).map(userRow).join("")}</div>`:emptyState("No people yet","Contributors will appear here as they join."),
    communities:comms.length?`<div class="list">${comms.map(c=>communityRow(normCommunity(c))).join("")}</div>`:emptyState("No hubs yet","Create the first hub.",`<button class="btn" data-create-community>Create hub</button>`),
    missions:miss.length?`<div class="list">${miss.map(missionCard).join("")}</div>`:emptyState("No live missions","Paid missions will appear here when businesses publish them.",`<button class="btn" data-go="earn">Open Earn</button>`)};
  const catTiles=`<div class="cat-grid">${[["Technology","zap"],["Education","book"],["Business","briefcase"],["Career","chart"],["Shopping","wallet"],["Lifestyle","heart"],["Local","pin"],["Hobbies","compass"]].map(c=>`<button class="cat-tile" data-explore-cat="${c[0]}"><span class="cat-ico">${icon(c[1])}</span>${c[0]}</button>`).join("")}</div>`;
  const trending=posts.length?`<h3 class="section-title">Trending in PULSE</h3><div class="trend-list">${posts.slice(0,4).map(post=>`<button class="trend-item" data-open-post="${post.id}"><span class="trend-ico">${icon("flame")}</span><span class="grow"><strong>${esc(post.title)}</strong><span>${esc(String(commOf(post)?.name||"").replace(/^r\//,"h/")||("h/"+(post.community||"pulse")))} · ${timeAgo(post.created_at)}</span></span><span class="am-chev">&rsaquo;</span></button>`).join("")}</div>`:"";
  const foryou=`${catTiles}${trending}${stories()}${tiles?`<div class="grid3">${tiles}</div>`:""}
  ${comms.length?`<h3 class="section-title">Suggested hubs</h3><div class="list">${comms.slice(0,6).map(c=>communityRow(normCommunity(c))).join("")}</div>`:""}
  ${users.length?`<h3 class="section-title">People to follow</h3><div class="list">${users.slice(0,6).map(userRow).join("")}</div>`:""}
  ${miss.length?`<h3 class="section-title">Paid missions</h3><div class="list">${miss.slice(0,4).map(missionCard).join("")}</div>`:""}`;
  return `${head("Explore","Discover what is real","Trending posts, hubs and paid missions from the live platform.")}${tabs}${searchBox}<div id="exploreResults">${tab==="foryou"?foryou:sec[tab]}</div>`;
}
function normCommunity(c){return {id:c.id,slug:c.slug||String(c.name||"").replace(/^[rh]\//,""),name:String(c.name||("h/"+c.slug)).replace(/^r\//,"h/"),
  title:c.title||c.name||c.slug,members:c.members??c.member_count??0,posts:c.posts??c.post_count??0,description:c.description||"",
  category:c.category||"",city:c.city||"",avatar_url:c.avatar_url||null,banner_url:c.banner_url||null,creator_id:c.creator_id||c.owner_id||null,
  joined:!!c.joined,requested:!!c.requested,pending_requests:c.pending_requests??0,saved:!!c.saved,posts:c.posts,created_at:c.created_at||null}}
const exploreLoaded={};let exploreErrAt=0;
let exploreLoading=false,exploreSeq=0;
async function loadExplore(tab="foryou"){
  if(exploreLoaded[tab]||Date.now()-exploreErrAt<15000)return;
  const seq=++exploreSeq;exploreLoading=true;
  try{const d=await api("/pulse/explore?tab="+encodeURIComponent(tab))||{};
    if(seq!==exploreSeq)return;
    const merged={...(state.explore||{})};
    for(const [k,v] of Object.entries(d)){if(!Array.isArray(v)||v.length||!asList(merged[k]).length)merged[k]=v}
    state.explore=merged;exploreLoaded[tab]=true;
  }catch(e){if(seq!==exploreSeq)return;exploreErrAt=Date.now();if(state.explore===null)state.explore={}}
  if(seq!==exploreSeq)return;
  exploreLoading=false;render({background:true});
}
function communityRow(c){
  const saved=isCommunitySaved(c);
  return `<div class="row-card community-card${c.banner_url?" has-card-banner":""}">${c.banner_url?`<img class="community-card-banner" src="${esc(c.banner_url)}" alt="">`:""}${avatar(c.title,c.avatar_url,"lg")}<div class="grow community-copy"><h3>${esc(c.name)}</h3><p>${linkify(c.description||"")}</p>
  <div class="chips"><span class="chip">${membersLabel(c)}</span>${c.posts!==undefined?`<span class="chip">${plural(c.posts,"post")}</span>`:""}${c.city?`<span class="chip">${icon("pin")} ${esc(c.city)}</span>`:""}${c.category?`<span class="chip">${esc(c.category)}</span>`:""}</div></div>
  <div class="community-actions">${signedIn()?`${hubJoinBtn(c)}${saveBtn("community",c.slug,saved,"Save")}`:`<button class="btn small" data-auth="login">Join</button>`}
  <button class="btn ghost small" data-community="${esc(c.slug)}">Open</button></div></div>`;
}
function ggIdOf(u){return u?.gg_id||u?.ggId||(u?.id?"G&G-"+String(u.id).replace(/-/g,"").slice(0,8).toUpperCase():"")}
function ggChip(u){const g=typeof u==="string"?u:ggIdOf(u);return g?`<button type="button" class="gg-id-chip" data-copy-gg="${esc(g)}" title="Unique GG ID — tap to copy" aria-label="Copy GG ID ${esc(g)}">${esc(g)}</button>`:""}
function userRow(u){
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
  return `<div class="row-card">${avatar(name,u.avatar_url||u.profile_photo||u.avatar)}<div class="grow"><h3><button class="namelink" data-user="${u.id}">${esc(name)}</button></h3>
  <p class="meta">${[ggChip(u),u.city?esc(u.city):"",Number(u.gritScore||u.grit_score||0)>=300?"GritScore "+num(u.gritScore||u.grit_score):"Building score",Number(u.followers_count||0)>0?plural(u.followers_count,"follower"):""].filter(Boolean).join(" · ")}</p></div>
  ${signedIn()&&String(u.id)!==String(myId())?`${followBtn(u)} <button class="btn ghost small" data-message-user="${u.id}">Message</button>`:""}</div>`;
}
function viewCommunities(){
  const tab=state.tabs.communities;
  const tabs=tabsHtml("communities",[["discover","All"],["city","My City"],["joined","My Hubs"],["popular","Popular"],["new","New"]]);
  if((tab==="joined"||tab==="city")&&!signedIn())return `${head("Hubs","Find your people","Join a hub, ask freely, share verified information.")}${tabs}<div class="card"><h3>Sign in to see ${tab==="city"?"hubs in your city":"joined hubs"}</h3><p style="color:var(--muted)">Your hubs live behind your Grit&Gigs account.</p><button class="btn" data-auth="login">Log in</button></div>`;
  const key=`communities:${tab}:${state.commQuery.trim().toLowerCase()}`;
  load(key,"/pulse/communities?tab="+tab+(state.commQuery.trim()?"&q="+encodeURIComponent(state.commQuery.trim()):""));
  if(signedIn())load("hubJoinRequests","/pulse/me/hub-join-requests");
  const incoming=signedIn()?asList(state.cache.hubJoinRequests?.incoming):[];
  const incomingHtml=incoming.length?`<h3 class="section-title">Join requests for your hubs</h3><div class="list hub-request-list">${incoming.map(r=>{const nm=r.name||"Member";return `<div class="row-card hub-request-row">${avatar(nm,r.avatar)}<div class="grow"><h3><button class="namelink" data-user="${r.user_id}">${esc(nm)}</button></h3><p class="meta">Wants to join h/${esc(r.slug)}${r.city?" · "+esc(r.city):""}</p></div><button class="btn small" data-hub-respond="${esc(r.slug)}:${r.user_id}:1">Accept</button><button class="btn ghost small" data-hub-respond="${esc(r.slug)}:${r.user_id}:0">Reject</button></div>`}).join("")}</div>`:"";
  const gate=cacheView(key,"Loading hubs.");
  const payload=gate?null:state.cache[key];
  const rows=gate?[]:asList(payload).map(normCommunity);
  const cityMissing=tab==="city"&&!!payload?.cityMissing;
  const city=payload?.city||state.me?.city||state.me?.user?.city||"";
  const empty=cityMissing
    ?emptyState("Set your city first","Add your city to your profile and hubs near you will show here.",`<button class="btn" data-go="settings">Set your city</button>`)
    :tab==="city"
      ?emptyState(`No ${city||"city"} hubs yet`,`No hub matches ${city||"your city"} yet. Create the first one for your city.`,`<button class="btn" data-create-community>Create hub</button>`)
      :emptyState(tab==="joined"?"No joined hubs yet":tab==="new"?"No new hubs yet":"No hubs found",
        tab==="joined"?"Join a hub and it will wait for you here.":"Try another search, or create the first hub for your city, skill or interest.",
        `<button class="btn" data-create-community>Create hub</button>`);
  return `${head("Hubs","Find your people","Join a hub, ask freely, share verified information.")}
  <div class="toolbar"><button class="btn" data-create-community>${icon("plus")} Create hub</button>
  <label class="searchbox comm-search">${icon("search")}<input id="commSearch" type="search" value="${esc(state.commQuery)}" placeholder="Search hubs" aria-label="Search hubs"></label></div>
  ${tabs}
  ${tab==="city"&&city&&!gate?`<p class="meta city-filter-note">${icon("pin")} Showing hubs for <strong>${esc(city)}</strong></p>`:""}
  ${incomingHtml}
  ${gate||`<div class="list">${rows.length?rows.map(communityRow).join(""):empty}</div>`}`;
}
function viewSaved(){
  if(!signedIn())return needLogin("Saved");
  const tab=state.tabs.saved;
  const key="saved:"+tab;
  load(key,"/pulse/saved?type="+tab);
  const tabs=tabsHtml("saved",[["all","All saved"],["posts","Posts"],["missions","Missions"],["communities","Hubs"]]);
  const gate=cacheView(key,"Loading your saved content.");if(gate)return head("Saved","Your saved content","")+tabs+gate;
  const d=state.cache[key]||{};
  const posts=asList(d.posts),missions=asList(d.missions),comms=asList(d.communities).map(normCommunity);
  const postsHtml=posts.length?`<h3 class="section-title">Saved posts</h3><div class="feed">${posts.map(postCard).join("")}</div>`
    :emptyState("No saved posts yet","Tap the bookmark on any post and it will wait for you here.",`<button class="btn" data-go="explore">Explore posts</button>`);
  const missHtml=missions.length?`<h3 class="section-title">Saved missions</h3><div class="list">${missions.map(m=>missionCard({...m,saved:true,saved_by_me:true})).join("")}</div>`
    :emptyState("No saved missions yet","Tap Save on any mission and it will wait for you here.",`<button class="btn" data-go="earn">Browse missions</button>`);
  const commHtml=comms.length?`<h3 class="section-title">Saved hubs</h3><div class="list">${comms.map(communityRow).join("")}</div>`
    :emptyState("No saved hubs yet","Tap Save on any hub and it will wait for you here.",`<button class="btn" data-go="communities">Discover hubs</button>`);
  const allHtml=(posts.length?postsHtml:"")+(missions.length?missHtml:"")+(comms.length?commHtml:"")
    ||emptyState("Nothing saved yet","Save a post, mission or hub and it will wait for you here.",`<button class="btn" data-go="explore">Explore PULSE</button>`);
  return `${head("Saved","Your saved content","Everything you bookmarked, from your account.")}
  ${tabs}
  ${tab==="posts"?postsHtml:tab==="communities"?commHtml:tab==="missions"?missHtml:allHtml}`;
}
/* Custom dropdown (black/lime) replacing native selects in Share/Ask/Campaign.
   Hidden input keeps the same name/value, so form payloads are unchanged. */
function customSelect(name,options,selected="",emptyHtml=""){
  const cur=options.find(o=>String(o.value)===String(selected))||options[0]||null;
  return `<div class="cselect" data-cselect>
   <input type="hidden" name="${esc(name)}" value="${esc(cur?cur.value:"")}">
   <button type="button" class="cselect-btn" data-cselect-btn aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(name)}: ${cur?esc(cur.label):"Select"}">
    <span class="cselect-label">${cur?esc(cur.label):"Select"}</span><span class="cselect-chev">${icon("down")}</span></button>
   <div class="cselect-menu" role="listbox" hidden>
    ${options.length?options.map(o=>`<button type="button" role="option" aria-selected="${cur&&String(o.value)===String(cur.value)}" class="cselect-opt${cur&&String(o.value)===String(cur.value)?" selected":""}" data-cselect-opt="${esc(o.value)}" data-cselect-text="${esc(o.label)}"><span class="cselect-opt-text">${esc(o.label)}${o.sub?`<small>${esc(o.sub)}</small>`:""}</span><span class="cselect-check">${icon("check")}</span></button>`).join(""):emptyHtml}
   </div></div>`;
}
function communitySelect(selected=""){
  const mine=state.communities.filter(c=>hubJoinState(c)==="MEMBER");
  const sel=mine.some(c=>c.slug===selected)?selected:"";
  return customSelect("community",mine.map(c=>({value:c.slug,label:c.name,sub:membersLabel(c)})),sel,
   `<div class="cselect-empty">${icon("users")}<b>No joined hubs yet</b><span>Send a join request to a hub. You can post after the hub owner accepts.</span><button type="button" class="btn small" data-go="communities">Find hubs</button><button type="button" class="btn small" data-create-community>Create hub</button></div>`);
}
/* Dropdown portal + anchor (brand-lime-105): menus move to <body> so a
   transformed ancestor (modal/card animation) cannot offset position:fixed
   to a wrong place. Anchor rect is re-read on scroll/resize/visualViewport. */
let popUid=0;
function popEl(w,sel){return w._pop||w.querySelector(sel)}
function portalPop(w,pop){
  if(!w.dataset.popId)w.dataset.popId="pop"+(++popUid);
  w._pop=pop;pop.dataset.popOwner=w.dataset.popId;
  if(pop.parentElement!==document.body)document.body.appendChild(pop);
  return pop;
}
function popOwner(el){
  const pop=el?.closest?.(".cselect-menu,.dpick-pop");
  if(pop?.dataset.popOwner)return document.querySelector(`[data-pop-id="${pop.dataset.popOwner}"]`);
  return el?.closest?.("[data-cselect],[data-dpick]")||null;
}
function anchorPop(btn,pop,minW,maxH){
  if(!btn||!pop||pop.hidden)return;
  const vv=window.visualViewport;
  const vw=vv?.width||window.innerWidth,vh=vv?.height||window.innerHeight;
  const vx=vv?.offsetLeft||0,vy=vv?.offsetTop||0;
  const r=btn.getBoundingClientRect(),gap=8,margin=10;
  pop.style.position="fixed";pop.style.zIndex="9999";pop.style.margin="0";pop.style.right="auto";pop.style.transform="none";
  const width=Math.min(Math.max(r.width,minW),vw-margin*2);
  pop.style.width=width+"px";
  pop.style.left=Math.max(vx+margin,Math.min(r.left,vx+vw-margin-width))+"px";
  const natural=Math.min(pop.scrollHeight||maxH,maxH,vh-margin*2);
  pop.style.maxHeight=natural+"px";
  const below=vy+vh-r.bottom-gap-margin,above=r.top-vy-gap-margin;
  const flip=below<Math.min(natural,180)&&above>below;
  const height=Math.min(natural,flip?above:below>0?below:natural);
  pop.style.maxHeight=Math.max(120,height)+"px";
  pop.style.top=(flip?Math.max(vy+margin,r.top-gap-height):r.bottom+gap)+"px";
  pop.classList.toggle("flip-up",flip);
}
function positionCSelect(w){anchorPop(w.querySelector("[data-cselect-btn]"),popEl(w,".cselect-menu"),220,280)}
function positionDatePick(w){anchorPop(w.querySelector("[data-date-btn]"),popEl(w,".dpick-pop"),300,420)}
let popRaf=0;
function repositionPops(){
  if(popRaf)return;
  popRaf=requestAnimationFrame(()=>{popRaf=0;
    $$("[data-cselect].open").forEach(positionCSelect);
    $$("[data-dpick].open").forEach(positionDatePick);});
}
window.addEventListener("resize",repositionPops);
window.visualViewport?.addEventListener("resize",repositionPops);
window.visualViewport?.addEventListener("scroll",repositionPops);
document.addEventListener("scroll",e=>{
 if(e.target.closest?.(".cselect-menu,.dpick-pop"))return;
 repositionPops();
},true);
function closeCSelects(except=null){$$("[data-cselect]").forEach(w=>{if(w!==except){w.classList.remove("open");const m=popEl(w,".cselect-menu");if(m)m.hidden=true;w.querySelector("[data-cselect-btn]")?.setAttribute("aria-expanded","false")}})}
/* Custom black/lime calendar picker replacing native date inputs.
   Hidden input keeps the same name and YYYY-MM-DD value, so form payloads
   are unchanged. Past dates are disabled (deadlines). */
const dateKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
function customDate(name,placeholder="Select date"){
  return `<div class="dpick" data-dpick>
   <input type="hidden" name="${esc(name)}" value="">
   <button type="button" class="dpick-btn" data-date-btn aria-haspopup="dialog" aria-expanded="false">
    <span class="dpick-label placeholder">${esc(placeholder)}</span><span class="dpick-ico">${icon("calendar")}</span></button>
   <div class="dpick-pop" role="dialog" aria-label="Choose date" hidden></div></div>`;
}
function closeDatePicks(except=null){$$("[data-dpick]").forEach(w=>{if(w!==except){w.classList.remove("open");
  const p=popEl(w,".dpick-pop");if(p)p.hidden=true;
  w.querySelector("[data-date-btn]")?.setAttribute("aria-expanded","false")}})}
function renderCalendar(w){
  const pop=popEl(w,".dpick-pop"),val=w.querySelector("input[type=hidden]").value;
  const today=new Date();today.setHours(0,0,0,0);
  let y=Number(w.dataset.viewY),m=Number(w.dataset.viewM);
  if(!y){const base=val?new Date(val+"T00:00:00"):today;y=base.getFullYear();m=base.getMonth()}
  w.dataset.viewY=y;w.dataset.viewM=m;
  const first=new Date(y,m,1),startDay=(first.getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  const monthName=first.toLocaleDateString("en-IN",{month:"long",year:"numeric"});
  let cells="";for(let i=0;i<startDay;i++)cells+="<span></span>";
  for(let d=1;d<=days;d++){const dt=new Date(y,m,d),k=dateKey(dt),past=dt<today;
    cells+=`<button type="button" class="dpick-day${k===val?" selected":""}${k===dateKey(today)?" today":""}"
      data-date-day="${k}" ${past?"disabled":""} aria-label="${dt.toLocaleDateString("en-IN",{day:"numeric",month:"long",year:"numeric"})}"
      aria-pressed="${k===val}">${d}</button>`}
  pop.innerHTML=`<div class="dpick-head">
    <button type="button" class="dpick-nav" data-date-nav="-1" aria-label="Previous month">${icon("back")}</button>
    <strong>${esc(monthName)}</strong>
    <button type="button" class="dpick-nav" data-date-nav="1" aria-label="Next month"><span class="dpick-next">${icon("back")}</span></button></div>
   <div class="dpick-week">${["Mo","Tu","We","Th","Fr","Sa","Su"].map(d=>`<span>${d}</span>`).join("")}</div>
   <div class="dpick-grid">${cells}</div>
   <div class="dpick-foot"><button type="button" class="dpick-foot-btn" data-date-today>Today</button>
    <button type="button" class="dpick-foot-btn ghost" data-date-clear>Clear</button></div>`;
}
function setDateValue(w,key){
  const inp=w.querySelector("input[type=hidden]"),label=w.querySelector(".dpick-label");
  inp.value=key||"";
  if(key){const d=new Date(key+"T00:00:00");
    label.textContent=d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
    label.classList.remove("placeholder");w.dataset.viewY=d.getFullYear();w.dataset.viewM=d.getMonth()}
  else{label.textContent="Select date";label.classList.add("placeholder")}
  inp.dispatchEvent(new Event("input",{bubbles:true}));
  closeDatePicks();w.querySelector("[data-date-btn]")?.focus();
}
function viewAsk(){
  const key="ask:"+state.tabs.ask;
  load(key,"/pulse/posts?kind=QUESTION&sort="+state.tabs.ask+"&limit=30");
  const gate=cacheView(key,"Loading questions.");
  const shown=gate?[]:asList(state.cache[key]?.posts||state.cache[key]);
  return `${head("Ask PULSE","Ask the Hub","Questions go to people who actually know the place, price or skill.")}
  <div class="cat-chips ask-cats">${["Tech","Career","Education","Business","Local","Shopping"].map(c=>`<button type="button" data-ask-cat="${c}">${c}</button>`).join("")}</div>
  ${signedIn()?`<div class="card ask-card" style="margin-bottom:16px"><form class="form" id="askForm">
    <div class="field"><label>Your question</label><input name="title" required maxlength="140" placeholder="Example: Best laptop service centre in Anna Nagar?"></div>
    <div class="field"><label>Details</label><textarea name="body" rows="3" placeholder="Add budget, area, deadline or what you already tried."></textarea></div>
    <div class="field"><label>Hub</label>${communitySelect(state.community||"")}</div>
    <button class="btn">Post question</button></form></div>`
  :`<div class="card" style="margin-bottom:16px"><p>Log in to ask the hub.</p><button class="btn" data-auth="login">Log in</button></div>`}
  ${tabsHtml("ask",[["recent","Recent"],["unanswered","Unanswered"],["popular","Popular"]])}
  ${gate||`<div class="feed">${shown.length?shown.map(postCard).join(""):emptyState(state.tabs.ask==="unanswered"?"No unanswered questions":"No questions yet","Questions from the hub will appear here.")}</div>`}`;
}

function syncPollBuilder(){
  const rows=document.getElementById("pollRows");if(!rows)return;
  [...rows.children].forEach((row,i)=>{row.querySelector(".poll-num").textContent=i+1;
    const inp=row.querySelector("input");inp.placeholder="Option "+(i+1);
    row.querySelector(".poll-count").textContent=inp.value.length+"/60";
    let rm=row.querySelector("[data-poll-remove]");
    if(rows.children.length>2&&!rm){rm=document.createElement("button");rm.type="button";rm.className="poll-remove";rm.dataset.pollRemove="";rm.setAttribute("aria-label","Remove option");rm.innerHTML=icon("x");row.appendChild(rm)}
    if(rows.children.length<=2&&rm)rm.remove();});
  const add=document.querySelector("[data-poll-add]");if(add)add.disabled=rows.children.length>=6;
  const hint=document.getElementById("pollHint");
  if(hint)hint.textContent=rows.children.length>=6?"Maximum 6 options":rows.children.length+" options · add up to "+(6-rows.children.length)+" more";
  const vals=[...rows.querySelectorAll("input")].map(i=>i.value.trim()).filter(Boolean);
  const prev=document.getElementById("pollPreview"),pr=document.getElementById("pollPreviewRows");
  if(prev&&pr){prev.hidden=vals.length<2;
    pr.innerHTML=vals.map(v=>`<div class="poll-preview-row"><span>${esc(v)}</span><i></i></div>`).join("");}
}
function viewCreate(){
  if(!signedIn())return needLogin("Create");
  return `${head("Create","Share something useful","Post information, ask a question, add photos or a video, or run a poll.")}
  <div class="card share-card"><form class="form share-form" id="createForm">
   <div class="field"><label for="shareTitle">Title</label><input id="shareTitle" name="title" required maxlength="140" placeholder="Write a clear title"></div>
   <div class="field"><label for="shareBody">Caption</label><textarea id="shareBody" name="body" rows="4" placeholder="What should people know?"></textarea></div>
   <div class="share-grid">
    <div class="field"><label>Hub</label>${communitySelect(state.community||"")}</div>
    <div class="field"><label>Photos or video</label>
     ${fileDrop("mediaFiles","image/*,video/*",{multiple:true,max:4,icon:"camera",title:"Add photos or video",hint:"Drop media here or browse. Attached to your post."})}
     <span class="upload-count" id="uploadCount"></span></div>
   </div>
   <div class="poll-builder" id="pollBuilder">
    <div class="poll-head"><span class="poll-head-icon">${icon("poll")}</span>
     <span class="poll-head-text"><b>Add a poll</b><small>Let people vote. 2 to 6 options.</small></span>
     <label class="poll-switch"><input type="checkbox" id="pollToggle" checked><span></span></label></div>
    <div class="poll-body" id="pollBody">
     <div class="poll-rows" id="pollRows">${[1,2].map(n=>`<div class="poll-row"><span class="poll-num">${n}</span><input name="pollOption" maxlength="60" placeholder="Option ${n}" autocomplete="off"><span class="poll-count">0/60</span></div>`).join("")}</div>
     <div class="poll-actions"><button type="button" class="poll-add" data-poll-add>${icon("plus")} Add option</button><span class="poll-hint" id="pollHint">2 options · add up to 4 more</span></div>
     <div class="poll-preview" id="pollPreview" hidden><p class="poll-preview-title">${icon("chart")} Live preview</p><div id="pollPreviewRows"></div></div>
    </div>
   </div>
   <button class="btn share-publish">${icon("plus")} Publish post</button></form></div>`;
}

/* ---------- Missions, earn, wallet, score ---------- */
const CAMPAIGN_TYPE_META={
 "Online":{icon:"compass",short:"Online",hint:"Check a website/link and submit link or screenshot"},
 "Field (On-site)":{icon:"pin",short:"Field",hint:"Visit a place, submit photo + what you observed"},
 "Survey":{icon:"poll",short:"Survey",hint:"Answer each poll question, add a note if you want"},
 "App Testing":{icon:"zap",short:"App Testing",hint:"Test an app, submit device + feedback + screenshot"}};
function missionType(m){const t=m?.campaign_type||m?.type||m?.evidence?.type||"Online";return CAMPAIGN_TYPE_META[t]?t:"Online"}
function typeConfig(m){return m?.type_config||m?.typeConfig||{}}
function typeBadge(m){const t=missionType(m);return `<span class="type-badge">${icon(CAMPAIGN_TYPE_META[t].icon)} ${CAMPAIGN_TYPE_META[t].short}</span>`}
function typeBriefHtml(m){
 const t=missionType(m),c=typeConfig(m);let rows=[];
 if(t==="Online")rows=[["Website / task link",c.websiteUrl],["Check these",(c.checkItems||[]).join(" · ")]];
 else if(t==="Field (On-site)")rows=[["Visit",[c.placeName,c.area].filter(Boolean).join(", ")],
  ["Check these",(c.questions?.length?c.questions.map((q,i)=>(i+1)+". "+q.question):(c.checkItems||[])).join(" · ")]];
 else if(t==="Survey"){const sq=(c.questions||[]).filter(q=>q&&typeof q==="object");
  rows=sq.length?[["Poll questions",sq.map((q,i)=>(i+1)+". "+q.question).join("  ")]]
   :c.options?.length?[["Poll question",c.question],["Options",(c.options||[]).join(" · ")]]
   :[["Questions",(c.questions||[]).map((q,i)=>(i+1)+". "+q).join("  ")]];}
 else rows=[["App",[c.appName,c.platform].filter(Boolean).join(" · ")],["App link",c.appLink],["Test steps",(c.testSteps||[]).join(" · ")]];
 rows=rows.filter(r=>r[1]);
 return `<div class="type-brief"><div class="type-brief-head">${typeBadge(m)}<span>${CAMPAIGN_TYPE_META[t].hint}</span></div>
 ${rows.map(r=>`<p><strong>${esc(r[0])}:</strong> ${linkify(r[1])}</p>`).join("")}</div>`;
}
function normMission(m){
  return {id:m.id,title:m.title,business:m.business||m.business_name||"",reward:m.reward,campaign_type:m.campaign_type,type_config:m.type_config,
    time:m.deadline?"Due "+fmtDate(m.deadline):"Flexible",
    slots:m.slots!==undefined&&m.slots!==null?plural(Math.max(0,(m.slots||0)-(m.slots_filled||0)),"slot")+" left":(m.slotsLeft!==undefined&&m.slotsLeft!==null?plural(Math.max(0,m.slotsLeft),"slot")+" left":""),
    place:m.location||m.place||"",desc:m.description||m.desc||"",category:m.category||"",status:m.my_status||m.status||"",
    saved:!!(m.saved_by_me||m.saved),matchScore:m.matchScore,business_user_id:m.business_user_id||m.owner_id||null,cover:m.cover_url||m.cover||null,joined_by_me:!!m.joined_by_me,my_status:m.my_status||m.myStatus||null,raw_status:m.raw_status||m.status||null,deadline:m.deadline||null,slotsLeft:m.slots!==undefined&&m.slots!==null?Math.max(0,(m.slots||0)-(m.slots_filled||0)):(m.slotsLeft!==undefined?m.slotsLeft:null)};
}
function availableMissions(list){const me=myId();return asList(list).map(raw=>raw.business!==undefined&&raw.desc!==undefined?raw:normMission(raw)).filter(m=>(m.slotsLeft===null||m.slotsLeft>0)&&!(me&&m.business_user_id&&String(m.business_user_id)===String(me))&&!m.joined_by_me)}
/* Why a mission cannot be accepted right now (own / joined / full / closed).
   Returns "" when it is open to accept. Saved + live-search missions use
   this so Accept is never offered for a mission the server would reject. */
function missionUnavailable(m){
  if(!m)return "Mission not found";
  const me=myId();
  if(me&&m.business_user_id&&String(m.business_user_id)===String(me))return "This is your own campaign";
  const myStatus=String(m.my_status||"").toUpperCase();
  if(["ACCEPTED","IN_REVIEW","APPROVED","SUBMITTED"].includes(myStatus))return "You already joined this mission";
  if((state.joinedMissionIds||[]).map(String).includes(String(m.id)))return "You already joined this mission";
  for(const k of Object.keys(state.cache||{})){
    if(!k.startsWith("myMissions:"))continue;
    const hit=asList(state.cache[k]).find(x=>String(x.mission_id||x.id)===String(m.id)&&String(x.status||"").toUpperCase()!=="REJECTED");
    if(hit)return "You already joined this mission";
  }
  if(asList(state.cache.campaigns).some(c=>String(c.mission_id||c.id)===String(m.id)&&c.is_owner!==false))return "This is your own campaign";
  if(m.slotsLeft!==null&&m.slotsLeft!==undefined&&Number(m.slotsLeft)<=0)return "All slots are full";
  const st=String(m.raw_status||"").toUpperCase();
  if(st&&!["OPEN","ACTIVE","LIVE"].includes(st))return "This mission is no longer open";
  if(m.deadline&&new Date(m.deadline).getTime()<Date.now())return "This mission has ended";
  return "";
}
function missionCard(raw){
  const m=raw.business!==undefined&&raw.desc!==undefined?raw:normMission(raw);
  const saved=isMissionSaved(m);
  const t=missionType(m);
  const lowSlots=m.slotsLeft!==null&&m.slotsLeft!==undefined&&Number(m.slotsLeft)>0&&Number(m.slotsLeft)<=3;
  const meta=[m.place?`<span class="mission-chip">${icon("pin")} ${esc(m.place)}</span>`:"",
    `<span class="mission-chip">${icon("clock")} ${esc(m.time)}</span>`,
    m.category&&String(m.category).toLowerCase()!==CAMPAIGN_TYPE_META[t].short.toLowerCase()?`<span class="mission-chip">${esc(m.category)}</span>`:"",
    m.matchScore!==undefined&&m.matchScore!==null&&Number(m.matchScore)>0?`<span class="mission-chip mission-match">${num(m.matchScore)}% match</span>`:""].join("");
  const unavailable=missionUnavailable(m);
  return `<article class="row-card mission mission-card2 earn-card">${m.cover?`<span class="mission-thumb mission-cover"><img src="${esc(m.cover)}" alt="" loading="lazy"></span>`:`<span class="mission-thumb earn-thumb">${icon(CAMPAIGN_TYPE_META[t].icon)}</span>`}
  <div class="mission-body"><div class="earn-top">${typeBadge(m)}${m.business?`<span class="mission-biz">${esc(m.business)}</span>`:""}${lowSlots?`<span class="earn-urgent">${icon("zap")} Almost full</span>`:""}</div>
  <h3>${esc(m.title)}</h3>
  ${m.desc?`<p class="mission-desc">${linkify(m.desc)}</p>`:""}
  <div class="mission-meta">${meta}${unavailable?`<span class="mission-chip mission-unavailable">${icon("lock")} Unavailable · ${esc(unavailable)}</span>`:""}</div></div>
  <div class="mission-side"><div class="earn-reward-box"><span class="mission-reward">${rs(m.reward)}</span><small>full reward · per approval</small></div>${m.slots?`<span class="mission-slots${lowSlots?" low":""}">${esc(m.slots)}</span>`:""}
  <div class="mission-actions"><button class="btn small earn-view" data-mission="${m.id}">View Details</button>${signedIn()?saveBtn("mission",m.id,saved,"Save"):""}</div></div></article>`;
}
function viewEarn(){
  if(!state.missionsLoaded&&!state.missionsError)loadMissions();
  if(signedIn()&&(walletBalance()===null||gritScoreValue(state.me)===null)){load("wallet","/pulse/wallet");load("me","/pulse/me?lite=1")}
  const f=state.missionFilter;
  const me=state.me;
  const avail=availableMissions(state.missions);const cats=[...new Set(avail.map(m=>m.category).filter(Boolean))];
  const ms=state.missionStats;
  return `${head("Earn","Earn Missions","Complete simple tasks, share verified information and get paid.")}
  ${tabsHtml("earn",[["all","All"],["online","Online"],["field","Field"],["surveys","Surveys"],["app-testing","App testing"]])}
  ${ms?`<div class="stats-grid home-stats" style="margin-bottom:16px">
    ${statCard("briefcase","Open missions",num(ms.openMissions),"Live paid missions")}${statCard("zap","Typical reward",Number(ms.openMissions||0)>0&&Number(ms.typicalReward||0)>0?rs(ms.typicalReward):"—","Median live reward")}${statCard("pin",ms.localCity?"Near "+esc(ms.localCity):"Field missions",num(ms.localMissions),"On-ground tasks")}${statCard("check",signedIn()?"Your approval rate":"Approval rate",(()=>{const v=signedIn()?ms.myApprovalRate:ms.approvalRate;const decided=signedIn()?(ms.myApproved??0)+(ms.myRejected??0):(ms.approved??0)+(ms.rejected??0);const hasCounts=(signedIn()?ms.myApproved:ms.approved)!==undefined;return v===null||v===undefined||(hasCounts&&decided===0)?"—":num(v)+"%"})(),signedIn()?"Your decided submissions":"Decided submissions")}</div>`:""}
  ${cats.length||f.category?`<div class="cat-chips" aria-label="Mission categories"><span class="cat-chips-label">Category</span><button class="${!f.category?"active":""}" data-mission-cat="">All</button>${cats.map(c=>`<button class="${f.category===c?"active":""}" data-mission-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>`:""}
  ${signedIn()&&me?`<div class="stats-grid earn-balance-grid" style="margin-bottom:16px">${statCard("wallet","Available balance",walletBalance()===null?"Loading…":rs(walletBalance()),"Wallet balance, same as Wallet and Billing")}${statCard("shield",gritScoreStats(me).approved!==undefined?"Missions approved":"GritScore",gritScoreStats(me).approved!==undefined?num(gritScoreStats(me).approved):gritScoreDisplay(gritScoreValue(me)),gritScoreStats(me).approved!==undefined?"Approved submissions":"Proof from real activity")}</div>`
    :signedIn()?"":`<div class="card" style="margin-bottom:16px"><p>Browse real paid missions. Log in to accept one and earn.</p><button class="btn" data-auth="login">Log in</button> <button class="btn soft" data-auth="signup">Create account</button> ${googleBtn()}</div>`}
  <div class="card" style="margin-bottom:16px"><form class="form filters" id="missionFilterForm">
    <div class="field"><label>Search</label><input name="q" value="${esc(f.q)}" placeholder="Price check, app test, store..."></div>
    <div class="field"><label>Category</label><input name="category" value="${esc(f.category)}" placeholder="Any category"></div>
    <div class="field"><label>Minimum reward (₹)</label><input name="minReward" type="number" min="0" max="1000000" step="1" value="${esc(f.minReward)}" placeholder="Any"></div>
    <div class="field"><label>Sort</label>${customSelect("sort",[["","Recommended"],["reward_desc","Highest reward"],["reward_asc","Lowest reward"],["newest","Newest"],["deadline","Deadline soon"]].map(o=>({value:o[0],label:o[1]})),f.sort)}</div>
    <div class="filter-actions"><button class="btn">Apply filters</button><button class="btn ghost" type="button" data-clear-mission-filter>Clear</button></div>
  </form></div>
  <div class="list">${avail.length?avail.map(missionCard).join("")
    :state.missionsError?emptyState("Missions could not load",state.missionsError,`<button class="btn soft" data-retry-missions>Try again</button>`)
    :(!state.missionsLoaded||state.missionsLoading)?loadingState("Loading live missions","rows")
    :emptyState("No missions match","No live paid missions match these filters right now. Check back soon or clear the filters.")}</div>
  <div class="card how-card"><h3>How missions work</h3><div class="steps">
   <div><span class="statico">${icon("compass")}</span><strong>1. Accept</strong><p>Pick a live paid mission that fits your city and skills.</p></div>
   <div><span class="statico">${icon("camera")}</span><strong>2. Submit evidence</strong><p>Upload a clear photo, screenshot or link with an honest summary.</p></div>
   <div><span class="statico">${icon("wallet")}</span><strong>3. Get paid</strong><p>Approved evidence credits your wallet. Withdraw to UPI from Wallet.</p></div></div>
   <button class="btn soft small" data-go="mymissions">Track My Missions</button></div>`;
}
let missionsSeq=0;
async function loadMissions(){
  const seq=++missionsSeq;state.missionsLoading=true;
  const f=state.missionFilter;const params=new URLSearchParams();
  if(state.tabs.earn&&state.tabs.earn!=="all")params.set("tab",state.tabs.earn);
  if(f.q)params.set("q",f.q);if(f.category)params.set("category",f.category);
  if(f.minReward)params.set("minReward",f.minReward);if(f.sort)params.set("sort",f.sort);
  state.missionsError=null;try{const d=await api("/pulse/missions?"+params.toString());
    if(seq!==missionsSeq)return;
    state.missions=asList(d?.missions||d).map(normMission);
    if(d?.stats)state.missionStats=d.stats;
  }catch(e){if(seq!==missionsSeq)return;state.missionsError=e.message;toast("Missions could not load: "+e.message)}
  if(seq!==missionsSeq)return;
  state.missionsLoading=false;
  if(!state.missionsError)state.missionsLoaded=true;render({background:true});
}
function missionModal(id){
  const mine=Object.keys(state.cache||{}).filter(k=>k.startsWith("myMissions:"))
    .flatMap(k=>asList(state.cache[k]).map(x=>({...x,id:x.mission_id||x.id,business:x.business||x.business_name,desc:x.description||x.desc,my_status:x.status})));
  const pools=[state.missions,state.homePicks,asList(state.explore?.missions),asList(state.search?.missions),
    asList(state.exploreSearch?.missions),state.liveMissions||[],mine,
    asList(state.cache["saved:all"]?.missions),asList(state.cache["saved:missions"]?.missions)];
  const hits=pools.flat().filter(x=>x&&String(x.id)===String(id));
  if(!hits.length){toast("Mission not found. Refresh the list.");return}
  /* Merge every copy so owner/joined/slots fields from any source count. */
  const merged=Object.assign({},...hits.slice().reverse());
  const m=normMission(merged);
  if(merged.business!==undefined)m.business=merged.business;
  if(merged.desc!==undefined&&!m.desc)m.desc=merged.desc;
  const unavailable=missionUnavailable(m);
  const facts=[[ "briefcase","Business",m.business],["pin","Location",m.place||"Online"],["clock","Deadline",m.time],["users","Slots",m.slots||"Open"]].filter(f=>f[2]);
  modal(`<div class="md-hero">${m.cover?`<img class="mission-detail-cover" src="${esc(m.cover)}" alt="">`:`<span class="md-hero-ico">${icon(CAMPAIGN_TYPE_META[missionType(m)].icon)}</span>`}
  <div class="md-hero-main"><div class="md-hero-top">${typeBadge(m)}<span class="md-reward">${rs(m.reward)}<small> reward</small></span></div>
  <h2>${esc(m.title)}</h2>${m.business?`<p class="md-biz">${esc(m.business)}</p>`:""}</div>
  <button class="iconbtn md-close" data-close aria-label="Close">${icon("x")}</button></div>
  <div class="md-facts">${facts.map(f=>`<span class="md-fact"><span class="md-fact-ico">${icon(f[0])}</span><span><small>${f[1]}</small><strong>${esc(f[2])}</strong></span></span>`).join("")}</div>
  ${m.desc?`<div class="md-section"><h3>About this mission</h3><p>${linkify(m.desc)}</p></div>`:""}
  ${typeBriefHtml(m)}
  <div class="md-steps"><span><i>1</i><strong>Accept</strong><small>Reserve your slot</small></span><span><i>2</i><strong>Submit proof</strong><small>Photo, link or answers</small></span><span><i>3</i><strong>Get paid</strong><small>Wallet after approval</small></span></div>
  <p class="meta md-note">${icon("shield")} Fake evidence lowers GritScore and blocks payout.</p>
  ${unavailable?`<p class="meta mission-unavailable-note">${icon("lock")} ${esc(unavailable)}. You cannot accept this mission.</p>`:""}
  <div class="md-actions">${signedIn()?`<button class="btn md-accept" data-accept="${m.id}" ${unavailable?"disabled aria-disabled=\"true\"":""}>${unavailable?esc(unavailable):"Accept mission"}</button> ${saveBtn("mission",m.id,isMissionSaved(m),"Save mission")} <button class="btn ghost" data-report="mission:${m.id}">Report</button>`
    :unavailable?`<button class="btn md-accept" disabled aria-disabled="true">${esc(unavailable)}</button>`
    :`<button class="btn md-accept" data-auth="login">Log in to accept</button>`}</div>`,"modal-mission-detail");
}
function findMyMission(id){
  for(const k of Object.keys(state.cache||{})){
    if(!k.startsWith("myMissions:"))continue;
    const hit=asList(state.cache[k]).find(m=>String(m.mission_id||m.id)===String(id));
    if(hit)return hit;
  }
  return state.missions.find(m=>String(m.id)===String(id))||{};
}
function evidenceModal(id){
  const m=findMyMission(id),t=missionType(m),c=typeConfig(m);
  const fileField=(label,hint,req)=>`<div class="field"><label>${label}${req?' <em>*</em>':""}</label>${fileDrop("files","image/*,video/*,.pdf",{multiple:true,max:5,required:!!req,icon:"camera",title:"Drop evidence here or browse",hint})}</div>`;
  let fields="";
  const surveyQs=t==="Survey"?(c.questions||[]).filter(q=>q&&typeof q==="object"&&q.options?.length):[];
  if(t==="Survey"&&surveyQs.length){
    fields=surveyQs.map((q,qi)=>`<div class="field"><label>${qi+1}. ${esc(q.question)} <em>*</em></label>
     <div class="survey-poll">${q.options.map(o=>`<label class="survey-opt"><input type="radio" name="surveyAnswer${qi}" value="${esc(o)}" required><span class="survey-dot" aria-hidden="true"></span><span>${esc(o)}</span></label>`).join("")}</div></div>`).join("")
     +`<div class="field"><label>Why? (optional)</label><textarea name="optionalText" rows="2" placeholder="One line is enough"></textarea></div>`
      +fileField("Screenshot (optional)","Only if it supports your answers.",false);
  }else if(t==="Survey"&&c.options?.length){
    fields=`<div class="field"><label>${esc(c.question||"Pick one option")} <em>*</em></label>
     <div class="survey-poll">${c.options.map((o,i)=>`<label class="survey-opt"><input type="radio" name="selectedOption" value="${esc(o)}" required><span class="survey-dot" aria-hidden="true"></span><span>${esc(o)}</span></label>`).join("")}</div></div>
     <div class="field"><label>Why? (optional)</label><textarea name="optionalText" rows="2" placeholder="One line is enough"></textarea></div>`
      +fileField("Screenshot (optional)","Only if it supports your answer.",false);
  }else if(t==="Survey"){
    fields=(c.questions||[]).map((q,i)=>`<div class="field"><label>${i+1}. ${esc(q)} <em>*</em></label><textarea name="answer${i}" required rows="2" placeholder="Your honest answer"></textarea></div>`).join("")
      +fileField("Screenshot (optional)","Only if it supports your answers.",false);
  }else if(t==="Field (On-site)"){
    const fq=Array.isArray(c.questions)?c.questions:[];
    fields=(fq.length?fq.map((q,qi)=>`<div class="field"><label>${qi+1}. ${esc(q.question)} <em>*</em></label>
     <div class="survey-poll">${(q.options||[]).map(o=>`<label class="survey-opt"><input type="radio" name="fieldAnswer${qi}" value="${esc(o)}" required><span class="survey-dot" aria-hidden="true"></span><span>${esc(o)}</span></label>`).join("")}</div></div>`).join(""):"")
     +`<div class="field"><label>Place / shop you visited <em>*</em></label><input name="visitedPlace" required placeholder="${esc(c.placeName||"Shop name, area")}"></div>
     <div class="field"><label>What did you observe / Answer <em>*</em></label><textarea name="summary" required rows="3" placeholder="Write what you saw / your answer — availability, crowd, service, display, offer, anything you checked"></textarea></div>`
     +fileField("Photo from the place","Clear photo from the place showing what you checked. Required.",true);
  }else if(t==="App Testing"){
    fields=`<div class="camp-grid ev-grid">
     <div class="field"><label>Your device <em>*</em></label><input name="device" required placeholder="Redmi Note 13 / iPhone 13"></div>
     <div class="field"><label>OS version</label><input name="osVersion" placeholder="Android 14 / iOS 17"></div>
     <div class="field"><label>Rating (1-5)</label><input name="rating" type="number" min="1" max="5" step="1" placeholder="4"></div>
     <div class="field"><label>Bug found?</label>${customSelect("bugFound",[{value:"no",label:"No bug"},{value:"yes",label:"Yes, bug found"}],"no")}</div></div>
     <div class="field"><label>Feedback / bugs <em>*</em></label><textarea name="summary" required rows="3" placeholder="What worked, what broke, where exactly?"></textarea></div>`
     +fileField("Screenshot / screen recording","Show the app screen or the bug. Required.",true);
  }else{
    fields=`<div class="field"><label>Result link</label><input name="link" type="text" inputmode="url" autocomplete="off" placeholder="example.in/result"></div>
     <div class="field"><label>What did you find? <em>*</em></label><textarea name="summary" required rows="3" placeholder="What did you check and what was the result?"></textarea></div>`
     +fileField("Screenshot","Add a screenshot, or give the result link above.",false);
  }
  modal(`<div class="ev-head"><span class="ev-head-ico">${icon(CAMPAIGN_TYPE_META[t].icon)}</span>
  <div class="ev-head-main"><div class="eyebrow">${esc(CAMPAIGN_TYPE_META[t].short)} mission · Submit for review</div><h2>${esc(m.title||"Submit proof")}</h2>
  <p>${[m.business_name||m.business,m.reward?rs(m.reward)+" reward":"",m.deadline?"Deadline "+fmtDate(m.deadline):""].filter(Boolean).map(x=>esc(x)).join(" · ")}</p></div>
  <button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></div>
  <div class="ev-steps" aria-hidden="true"><span class="on"><i>1</i>Add proof</span><span><i>2</i>Confirm genuine</span><span><i>3</i>Business reviews</span></div>
  ${typeBriefHtml(m)}
  <form class="form ev-form" id="evidenceForm" novalidate data-id="${id}" data-type="${esc(t)}" data-qcount="${(c.questions||[]).filter(q=>typeof q==="string").length}" data-sqcount="${surveyQs.length}" data-fqcount="${t==="Field (On-site)"?(c.questions||[]).length:0}">
   ${fields}
   <label class="check-row"><input type="checkbox" name="genuine" required aria-label="This evidence is genuine and collected by me"><span class="check-box" aria-hidden="true">${icon("check")}</span><span class="check-tx"><strong>This evidence is genuine</strong><span>Collected by me, honestly and without edits.</span></span></label>
   <div class="ev-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button type="submit" class="btn ev-submit">${icon("check")} Submit for review</button></div></form>`,"modal-evidence-submit");
}
function evidenceLinks(ev){
  if(!ev)return"";
  const files=[...(ev.files||[]),...(ev.file_urls||[])];
  const facts=[ev.visitedPlace?["Visited",ev.visitedPlace]:null,
    ev.price!==undefined&&ev.price!==null?["Price seen",rs(ev.price)]:null,
    ev.device?["Device",ev.device+(ev.osVersion?" · "+ev.osVersion:"")]:null,
    ev.rating?["Rating",ev.rating+" / 5"]:null,
    ev.bugFound!==undefined&&ev.type==="App Testing"?["Bug found",ev.bugFound?"Yes":"No"]:null].filter(Boolean);
  const answers=Array.isArray(ev.answers)&&ev.answers.length>1
    ?ev.answers.map((a,i)=>`<p class="ev-answer"><strong>${i+1}. ${esc(a.question)}</strong><br>Selected: <strong>${linkify(a.answer)}</strong></p>`).join("")
      +(ev.optionalText?`<p class="ev-answer">${linkify(ev.optionalText)}</p>`:"")
    :ev.selectedOption?`<p class="ev-answer"><strong>${esc(ev.question||"Survey")}</strong><br>Selected: <strong>${esc(ev.selectedOption)}</strong>${ev.optionalText?`<br>${linkify(ev.optionalText)}`:""}</p>`
    :Array.isArray(ev.answers)?ev.answers.map((a,i)=>`<p class="ev-answer"><strong>${i+1}. ${esc(a.question)}</strong><br>${linkify(a.answer)}</p>`).join(""):"";
  return `${facts.length?`<div class="ev-facts">${facts.map(f=>`<span><small>${esc(f[0])}</small><strong>${esc(f[1])}</strong></span>`).join("")}</div>`:""}
   ${answers}${ev.summary&&!answers?`<p>${linkify(ev.summary)}</p>`:""}
   ${(()=>{const href=ev.link?normalizePublicLink(ev.link):null;return href?`<p><button class="linkbtn" data-evidence-link="${esc(href)}">Open evidence link</button></p>`:ev.link?`<p class="meta">Evidence link hidden — it is not a valid public link.</p>`:""})()}
   ${(()=>{const urls=files.map(f=>typeof f==="string"?f:f?.url).filter(Boolean);
     return urls.length?`<div class="ev-files">${urls.map((url,i)=>`<button type="button" class="ev-file" data-evidence="${esc(url)}" data-evidence-idx="${i}" data-evidence-group="${esc(JSON.stringify(urls))}" aria-label="Preview evidence file ${i+1}"><span class="ev-file-ico">${icon("camera")}</span><span class="ev-file-tx"><strong>Evidence file ${i+1}</strong><small>Tap to preview</small></span></button>`).join("")}</div>`:""})()}`;
}
function txRow(x){
  const amt=Number(x.amount??x.amount_inr??0);
  const isWithdraw=String(x.kind||"").toUpperCase()==="WITHDRAWAL"||/withdraw/i.test(String(x.title||""));
  const note=isWithdraw?WITHDRAW_REFLECT_NOTE:x.note;
  return `<div class="row-card"><span class="statico">${icon("wallet")}</span><div class="grow"><h3>${esc(moneyText(x.title||String(x.kind||"Transaction").replace(/_/g," ")))}</h3>
  <p class="meta">${esc(moneyText(x.method||""))}${x.method?" · ":""}${fmtDate(x.created_at)}</p>${note?`<p class="meta tx-note${isWithdraw?" withdraw-reflect-note":""}">${isWithdraw?icon("clock"):""}${esc(moneyText(note))}</p>`:""}</div>
  <div class="stack right"><strong class="${amt>=0?"green":""}">${amt>=0?"+":"-"}${rs(Math.abs(amt))}</strong>
  ${x.status?`<span class="chip tx-status">${esc(String(x.status).replace(/_/g," "))}</span>`:""}</div></div>`;
}
function kycCard(){
  load("kyc","/kyc/status");
  if(state.cache.kyc===undefined)return `<div class="card kyc-card" id="kycCard" style="margin-top:16px" aria-busy="true"><div class="kyc-head"><span class="pref-ico">${icon("shield")}</span><div class="grow"><h3>Checking KYC status</h3><p class="meta">Loading your verification status…</p></div></div>${pulseLoader("Loading KYC status","pl-small pl-left")}</div>`;
  if(state.cache.kyc===null)return `<div class="card kyc-card" id="kycCard" style="margin-top:16px"><div class="kyc-head"><span class="pref-ico">${icon("shield")}</span><div class="grow"><h3>KYC status could not load</h3><p class="meta">${esc(state.cacheErr.kyc||"Please try again.")}</p></div></div><button class="btn soft small" data-retry="kyc">Try again</button></div>`;
  const d=state.cache.kyc,k=d?.kyc,verified=!!d?.kycVerified||k?.status==="APPROVED";
  const status=verified?"APPROVED":(k?.status||"NOT_SUBMITTED");
  const label={APPROVED:"KYC verified",PENDING:"KYC under review",REJECTED:"KYC rejected — submit again",NOT_SUBMITTED:"KYC not submitted"}[status];
  const note=verified?"You can withdraw your earnings to UPI.":status==="PENDING"?"Admin is reviewing your document. You will get a notification after approval or rejection.":status==="REJECTED"?("Reason: "+esc(k.reviewNotes||"Please submit a clearer document.")):"Complete KYC once to withdraw earnings. Your full ID number is never stored — only the last 4 characters are saved masked.";
  return `<div class="card kyc-card" id="kycCard" style="margin-top:16px"><div class="kyc-head"><span class="pref-ico">${icon("shield")}</span><div class="grow"><h3>${label}</h3><p class="meta">${note}</p>${k?`<p class="meta">${esc(k.docType||"")} ${esc(k.idNumberMasked||"")}${k.submittedAt?" · submitted "+fmtDate(k.submittedAt):""}</p>`:""}</div><span class="kyc-status kyc-${status.toLowerCase()}">${esc(status.replace("_"," "))}</span></div>
  ${verified||status==="PENDING"?"":`<form class="form kyc-form" id="kycForm">
   <div class="field kyc-name-field"><label>Full name (as on ID)</label><input name="fullName" required minlength="2" autocomplete="name" placeholder="Your full name"></div>
   <div class="field kyc-type-field"><label>ID type</label>${customSelect("docType",["Aadhaar","PAN","Passport","Driving Licence","Voter ID"].map(v=>({value:v,label:v})),"Aadhaar")}</div>
   <div class="field kyc-number-field"><label>ID number</label><input name="idNumber" required minlength="4" autocomplete="off" placeholder="Enter ID number"></div>
   <div class="field kyc-file-field"><label>ID document</label>${fileDrop("file",".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf",{required:true,icon:"shield",title:"Drop your ID here or browse",hint:"JPG, PNG or PDF, max 10 MB. Private, admin review only."})}</div>
   <button class="btn kyc-submit">${icon("shield")} Submit KYC for review</button></form>`}</div>`;
}

function viewWallet(){
  if(!signedIn())return needLogin("Wallet");
  load("wallet","/pulse/wallet");load("kyc","/kyc/status");
  const gate=cacheView("wallet","Loading your wallet.");if(gate)return head("Wallet","Your earnings","")+gate;
  const w=state.cache.wallet||{};
  const txs=state.walletTx||asList(w.transactions);
  const minW=Number(w.minWithdrawal||100);
  return `${head("Wallet","Your earnings, withdrawals and transactions.","Withdraw to UPI after a mission is approved. Payouts are processed by admin.")}
  <section class="wallet-hero"><span class="wallet-hero-ico">${icon("wallet")}</span>
   <span>Available Balance</span><strong>${rs(w.balance)}</strong>
   <small>Withdrawable ${rs(w.withdrawableBalance)}${Number(w.bonusBalance||0)?" · bonus "+rs(w.bonusBalance):""}</small>
   <div class="wallet-hero-btns"><button class="btn wallet-add-btn" data-wallet-add>Add money</button><button class="btn wallet-withdraw-btn" data-wallet-withdraw>Withdraw (UPI)</button>
   <button class="btn wallet-earn-btn" data-go="earn">Earn more</button></div></section>
  <p class="meta wallet-fee-note">You always receive the full reward. The PULSE Campaign Service Fee is paid on top by the campaign owner (tiered by reward budget and owner plan). Example: a ₹1,000 reward credits you the full ₹1,000.</p>
  <h3 class="section-title">Earnings Summary</h3>
  <div class="stats-grid wallet-summary">${statCard("wallet","Mission earnings",rs(w.totalEarned),"Approved missions only — top-ups, admin credit and refunds are not earnings")}${statCard("clock","Pending approval",rs(w.pendingApproval),num(w.pendingCount)+" submission"+(Number(w.pendingCount)===1?"":"s")+" in review")}${statCard("download","Withdrawn (paid)",rs(w.totalWithdrawn),num(w.payoutsCompleted)+" completed payout"+(Number(w.payoutsCompleted)===1?"":"s")+(Number(w.payoutsPending)?" · "+rs(w.pendingWithdrawn)+" pending":""))}${statCard("check","Completed payouts",num(w.payoutsCompleted),num(w.payoutsPending)+" pending admin payout"+(Number(w.payoutsPending)===1?"":"s")+(w.kycVerified?" · KYC verified":""))}</div>
  ${kycCard()}
  ${(()=>{const bal=Number(w.withdrawableBalance||0),can=bal>=minW;return `<div class="card" id="withdrawCard" style="margin-top:16px"><h3>Withdraw to UPI</h3>${can?"":`<p class="meta wallet-min-note">Minimum withdrawal is ${rs(minW)}. Your withdrawable balance is ${rs(bal)} — earn ${rs(minW-bal)} more from approved missions to withdraw.</p>`}<form class="form" id="withdrawForm">
   <div class="field"><label>Amount (₹, minimum ${num(minW)})</label><input name="amount" type="number" inputmode="numeric" min="${can?minW:0}" max="${Math.max(bal,minW)}" step="1" placeholder="${can?num(minW):"Minimum "+num(minW)}" ${can?"required":"disabled"}></div>
   <div class="field"><label>UPI ID</label><input name="upi" ${can?"required":"disabled"} value="${esc(w.defaultUpiId||"")}" placeholder="yourname@okbank" pattern=".+@.+"></div>
   <button class="btn" ${can?"":"disabled"}>Withdraw via UPI</button><p class="meta withdraw-reflect-note">${icon("clock")}${WITHDRAW_REFLECT_NOTE}</p></form></div>`})()}
  <div class="sec-head"><h3 class="section-title">Recent Transactions</h3></div>
  ${txs.length?`<div class="list">${txs.map(txRow).join("")}</div>
    ${txs.length>=50&&state.walletHasMore!==false?`<div class="loadmore"><button class="btn ghost" data-wallet-more>Load more transactions</button></div>`:""}`
    :emptyState("No transactions yet","Approved mission earnings and withdrawals will appear here.")}
  ${asList(w.withdrawals).length?`<h3 class="section-title">Withdrawals</h3><div class="list">${asList(w.withdrawals).map(x=>`<div class="row-card"><div class="grow"><h3>${rs(x.amount)} to ${esc(x.upi_id||x.upiId||"")}</h3><p class="meta">${esc(x.status)} · ${fmtDate(x.created_at)}</p>${String(x.status).toUpperCase()!=="REJECTED"?`<p class="meta withdraw-reflect-note">${icon("clock")}${WITHDRAW_REFLECT_NOTE}</p>`:""}</div></div>`).join("")}</div>`:""}`;
}
function viewScore(){
  if(!signedIn())return needLogin("GritScore");
  load("gritscore","/pulse/me/gritscore");
  const gate=cacheView("gritscore","Loading your proof card.");if(gate)return head("GritScore","Proof people can trust","")+gate;
  const g=state.cache.gritscore||{},m=g.metrics||{},defs=g.metricDefinitions||{};
  const u=state.me?.user||state.me||{};
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"PULSE contributor";
  const pct=v=>v===null||v===undefined?"—":num(v)+"%";
  const scoreVal=(g.score===null||g.score===undefined||isNaN(Number(g.score)))?null:Number(g.score);
  const tier=scoreVal===null||scoreVal<=300?"Building — complete your first mission":scoreVal>=750?"Trusted Contributor":scoreVal>=600?"Rising Contributor":"Contributor";
  const metric=(label,val,def)=>`<div class="metric-row"><div class="grow"><strong>${label}</strong>${def?`<span class="meta block">${esc(def)}</span>`:""}
    <div class="meter"><i style="width:${val===null||val===undefined?0:Math.min(100,Math.max(0,Number(val)))}%"></i></div></div><strong>${pct(val)}</strong></div>`;
  return `<div class="score-hero"><h2>Your GritScore</h2>
  <div class="score-shield"><span class="laurel left">${icon("trophy")}</span><div class="shield-core">${icon("shield")}<strong>${gritScoreDisplay(scoreVal)}</strong>${scoreVal!==null&&scoreVal>=300?`<span>/ 900</span>`:""}</div><span class="laurel right">${icon("trophy")}</span></div>
  <div class="score-tier">${tier}</div>
  <div class="score-scale"><i style="width:${scoreVal===null?0:Math.min(100,Math.max(0,(scoreVal-300)/600*100))}%"></i></div>
  <div class="scale-nums"><span>300</span><span>600</span><span>750</span><span>900</span></div>
  <div class="score-stats">
   <div>${icon("briefcase")}<span>Missions completed</span><strong>${num(g.missionsCompleted??g.stats?.approved)}</strong></div>
   <div>${icon("check")}<span>Accuracy</span><strong>${pct(m.accuracy)}</strong></div>
   <div>${icon("shield")}<span>Reliability</span><strong>${pct(m.reliability)}</strong></div>
   <div>${icon("trophy")}<span>Rank</span><strong>${g.rank?"#"+num(g.rank):"—"}</strong></div></div>
  <p class="score-name">${esc(name)} · strictly from verified approved missions; social activity alone earns nothing${g.totalRanked?" · ranked among "+num(g.totalRanked)+" contributors":""}</p>
  <button class="btn" data-share-score>Share proof card</button></div>
  <div class="card" style="margin-top:16px"><h3>Proof metrics</h3>
  ${metric("Accuracy",m.accuracy,defs.accuracy)}
  ${metric("Completion",m.completion,defs.completion)}
  ${metric("Reliability",m.reliability,defs.reliability)}
  ${metric("Evidence quality",m.evidenceQuality,defs.evidenceQuality)}
  <p style="color:var(--muted)">A dash means there is not enough real activity yet to compute that metric.</p></div>
  <div class="card" style="margin-top:16px"><h3>Score breakdown</h3>
  ${g.breakdown&&Object.keys(g.breakdown).length?Object.entries(g.breakdown).map(([k,v])=>`<div class="break-row"><span>${esc(String(k).replace(/_/g," "))}</span><strong>${Number(v)>0?"+":""}${esc(v)}</strong></div>`).join("")
    :`<p style="color:var(--muted)">Your breakdown appears as real activity is scored.</p>`}
  <div class="break-row"><span>Approved missions</span><strong>${num(g.stats?.approved)}</strong></div>
  <div class="break-row"><span>Rejected submissions</span><strong>${num(g.stats?.rejected)}</strong></div>
  <div class="break-row"><span>Posts</span><strong>${num(g.stats?.posts)}</strong></div>
  <div class="break-row"><span>Comments</span><strong>${num(g.stats?.comments)}</strong></div>
  ${g.legacy?`<div class="break-row"><span>Completed barters</span><strong>${num(g.legacy.bartersCompleted)}</strong></div>
  <div class="break-row"><span>Reviews received</span><strong>${num(g.legacy.reviewsReceived)}</strong></div>`:""}
  <div class="break-row"><span>Activity points, last 30 days</span><strong>${num(g.activityPointsLast30Days)}</strong></div></div>
  <div class="card" style="margin-top:16px"><h3>How to improve your score</h3>
  <div class="steps"><div><span class="statico">${icon("zap")}</span><strong>Complete missions</strong><p>Approved evidence is the strongest proof.</p><button class="linkbtn" data-go="earn">Browse missions</button></div>
  <div><span class="statico">${icon("edit")}</span><strong>Post useful information</strong><p>Real posts, comments and votes build trust.</p><button class="linkbtn" data-go="create">Create post</button></div>
  <div><span class="statico">${icon("users")}</span><strong>Help your hub</strong><p>Answer questions from people near you.</p><button class="linkbtn" data-go="ask">Answer questions</button></div></div>
  <p style="color:var(--muted)">Rejected or fake evidence reduces your score.</p></div>`;
}
function viewMyMissions(){
  if(!signedIn())return needLogin("My missions");
  const statusParam={all:"all",progress:"in-progress",submitted:"submitted",approved:"approved",rejected:"rejected"}[state.tabs.mymissions]||"all";
  const key="myMissions:"+statusParam;
  load(key,"/pulse/my-missions?status="+statusParam);
  load("myMissionsSummary","/pulse/my-missions/summary");load("wallet","/pulse/wallet");
  const tabs=tabsHtml("mymissions",[["all","All"],["progress","In progress"],["submitted","Submitted"],["approved","Approved"],["rejected","Rejected"]]);
  const gate=cacheView(key,"Loading your missions.");if(gate)return head("My missions","","")+tabs+gate;
  const rows=asList(state.cache[key]);
  const sum=state.cache.myMissionsSummary;
  return `<div class="my-missions-page">${head("My missions","Accepted, submitted and approved","Track every mission and its review status.")}
  ${sum?`<div class="stats-grid home-stats my-missions-stats" style="margin-bottom:16px">
    ${statCard("zap","In progress",num(sum.in_progress),"Accepted missions")}${statCard("clock","Under review",num(sum.under_review),rs(sum.pending_inr)+" pending")}${statCard("check","Approved",num(sum.approved),(totalEarnedValue()===null?"—":rs(totalEarnedValue()))+" earned")}${statCard("briefcase","Total missions",num(sum.total),num(sum.rejected)+" rejected")}</div>`:""}
  ${tabs}
  <div class="list my-missions-list">${rows.length?rows.map(m=>{const st=String(m.status||"").toUpperCase();const pct=st==="APPROVED"||st==="REJECTED"?100:st==="IN_REVIEW"?66:33;const step=st==="APPROVED"?3:st==="IN_REVIEW"?2:1;const meta=[m.business_name||m.business,m.location].filter(Boolean);const cover=m.cover_url||m.cover;return `<article class="row-card my-mission-card st-card-${esc(st.toLowerCase())}">
    <span class="my-mission-thumb">${cover?`<img src="${esc(cover)}" alt="" loading="lazy">`:icon(CAMPAIGN_TYPE_META[missionType(m)].icon)}</span>
    <div class="grow my-mission-body">
    <div class="my-mission-head"><h3>${esc(m.title)}</h3><span class="status-pill st-${esc(st.toLowerCase())}">${esc(st.replace(/_/g," "))}</span></div>
    <div class="my-mission-meta">${typeBadge(m)}<span class="my-mission-reward">${rs(m.reward)}</span>${meta.length?`<span>${meta.map(x=>esc(x)).join(" · ")}</span>`:""}${m.deadline?`<span class="my-mission-deadline">${icon("clock")} ${fmtDate(m.deadline)}</span>`:""}</div>${st==="ACCEPTED"?typeBriefHtml(m):""}
    ${m.review_note?`<p class="meta my-mission-note">${esc(m.review_note)}</p>`:""}
    <div class="my-mission-timeline" aria-label="Progress ${pct}%">${["Accepted","In review",st==="REJECTED"?"Rejected":st==="CANCELLED"?"Cancelled":"Approved"].map((label,i)=>`<span class="${i<step?"done":i===step-1?"now":""}${(st==="REJECTED"||st==="CANCELLED")&&i===2?" bad":""}"><i>${i<step?icon("check"):""}</i><small>${label}</small></span>`).join("")}</div>
    <div class="my-mission-progress-row"><div class="mission-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><span>${pct}%</span></div>
    ${m.evidence?`<div class="my-mission-evidence">${evidenceLinks(m.evidence)}</div>`:""}
    <div class="row-actions my-mission-actions"><button class="btn soft small" data-mission="${m.mission_id||m.id}">View details</button>${st==="ACCEPTED"||st==="REJECTED"?`<button class="btn small my-mission-submit" data-submit-mission="${m.mission_id||m.id}" ${m.deadline&&new Date(m.deadline)<new Date()?"disabled":""}>${st==="REJECTED"?"Resubmit evidence":"Submit evidence"}</button>`:""}
    ${(m.submission_id||m.id)&&["IN_REVIEW","REJECTED","APPROVED"].includes(st)?`<button class="btn ghost small" data-dispute="${m.submission_id||m.id}">Raise dispute</button>`:""}</div>
    </div></article>`}).join("")
    :emptyState(statusParam!=="all"?"Nothing in this tab yet":"No missions yet",statusParam!=="all"?"Missions with this status will appear here.":"Accept a paid mission and it will be tracked here.",`<button class="btn" data-go="earn">Browse paid missions</button>`)}</div></div>`;
}
function leaderboardScoreHtml(x){
  const score=Number((x.gritScore??x.grit_score)||0);
  if(score>=300){
    const pct=Math.max(4,Math.min(100,Math.round(((score-300)/600)*100)));
    return `<div class="rank-score-panel scored" aria-label="GritScore ${num(score)} of 900">
      <span class="rank-score-label">${icon("shield")} GritScore</span>
      <span class="rank-score-value">${num(score)}<small>/900</small></span>
      <span class="rank-score-track" aria-hidden="true"><i style="width:${pct}%"></i></span></div>`;
  }
  const approved=Number(x.approved||0),posts=Number(x.posts||0),comments=Number(x.comments||0);
  const pct=Math.min(72,10+approved*18+posts*8+comments*3);
  const caption=approved>0?"Approved work counted":posts>0?"Hub activity counted":"Complete a mission to rise";
  return `<div class="rank-score-panel building" aria-label="Building score. ${caption}">
    <span class="rank-building-chip">${icon("shield")} Building score</span>
    <span class="rank-score-track building-track" aria-hidden="true"><i style="width:${pct}%"></i></span>
    <small>${caption}</small></div>`;
}
function leaderboardRowHtml(x,i){
  const name=x.name||((x.first_name||"")+" "+(x.last_name||"")).trim()||"Member";
  const rank=Number(x.rank||i+1);
  const meta=[
    x.city?`<span>${icon("pin")}${esc(x.city)}</span>`:"",
    Number(x.approved||0)>0?`<span>${icon("check")}${num(x.approved)} approved mission${Number(x.approved)===1?"":"s"}</span>`:"",
    Number(x.posts||0)>0?`<span>${icon("grid")}${num(x.posts)} post${Number(x.posts)===1?"":"s"}</span>`:"",
    Number(x.followers||0)>0?`<span>${icon("users")}${num(x.followers)} follower${Number(x.followers)===1?"":"s"}</span>`:""
  ].filter(Boolean).join("");
  const medalLabel=rank===1?"Champion":rank===2?"Runner-up":rank===3?"Top 3":"Rank";
  return `<article class="row-card rank-row${rank<=3?" rank-top rank-top-"+rank:""}${x.is_me?" rank-me":""}">
    <span class="rank-medal rank-medal-${rank<=3?rank:"plain"}" aria-label="Rank ${rank}${rank<=3?", "+medalLabel:""}">
      ${rank<=3?icon("trophy"):""}<strong>${num(rank)}</strong></span>
    <span class="rank-avatar">${avatar(name,x.avatar_url||x.avatar||x.profile_photo)}</span>
    <div class="rank-identity">
      <h3><button class="namelink" data-user="${x.id}">${esc(name)}</button>${rank<=3?`<span class="rank-title">${medalLabel}</span>`:""}${x.is_me?`<span class="rank-you">You</span>`:""}${ggChip(x)}</h3>
      <div class="rank-meta">${meta||`<span>${icon("zap")}New contributor</span><span>${icon("briefcase")}First mission pending</span>`}</div>
    </div>
    ${leaderboardScoreHtml(x)}
    <div class="rank-actions">${followBtn(x,"btn soft small rank-follow")}</div>
  </article>`;
}
function viewLeaderboard(){
  const tab=state.tabs.leaderboard;
  const params={overall:"period=overall&scope=overall",month:"period=month&scope=overall",
    city:"period=overall&scope=city",friends:"period=overall&scope=friends"}[tab]||"period=overall&scope=overall";
  const tabs=tabsHtml("leaderboard",[["overall","Overall"],["month","This month"],["city","My city"],["friends","Friends"]]);
  if((tab==="city"||tab==="friends")&&!signedIn())
    return `${head("Leaderboard","Top contributors","")}${tabs}${needLogin("Leaderboard")}`;
  const key="leaderboard:"+tab;
  load(key,"/pulse/leaderboard?"+params);
  const gate=cacheView(key,"Loading top contributors.");
  if(gate)return head("Leaderboard","Top contributors","")+tabs+gate;
  const payload=state.cache[key];
  const rows=dedupePeople(asList(payload).length?asList(payload):(tab==="overall"?state.leaderboard:[]));
  const cityMissing=tab==="city"&&!!payload?.cityMissing;
  const city=payload?.city||state.me?.city||state.me?.user?.city||"";
  if(tab==="overall")state.leaderboard=rows;
  const myIdx=rows.findIndex(x=>x.is_me||String(x.id)===String(myId()));
  const sub=tab==="month"?"Ranked by activity since the first of this month."
    :tab==="city"?(city?`Contributors in ${city}, ranked by real activity.`:"Contributors in your city, ranked by real activity.")
    :tab==="friends"?"You and the people you follow, ranked by real activity."
    :"Ranked by approved missions and hub posts.";
  return `${head("Leaderboard","Top contributors on the platform.",sub)}
  ${tabs}
  ${myIdx>=0?`<div class="card your-pos"><span class="your-pos-badge">${icon("trophy")}</span><div class="grow"><h3>Your position</h3><p><strong>#${num(rows[myIdx].rank||myIdx+1)}</strong> of ${num(rows.length)} contributors</p></div>${leaderboardScoreHtml(rows[myIdx])}</div>`:""}
  <div class="list leaderboard-list">${rows.length?rows.map((x,i)=>leaderboardRowHtml(x,i)).join("")
    :cityMissing?emptyState("Set your city first","Add your city to your profile and contributors near you will be ranked here.",`<button class="btn" data-go="settings">Set your city</button>`)
    :emptyState(tab==="friends"?"No friends ranked yet":tab==="month"?"No activity this month yet":tab==="city"?`No ${city||"city"} contributors yet`:"No contributors here yet",
      tab==="friends"?"Follow contributors and they will be ranked here with you.":tab==="city"?`No contributor from ${city||"your city"} is ranked yet. Complete a mission or post something useful to appear here.`:"Complete a mission or post something useful to appear here.",
      tab==="friends"?`<button class="btn" data-go="explore">Find people to follow</button>`:"")}</div>`;
}

/* ---------- Profile (own + other users), settings ---------- */
function profileHeader(u,stats,actions,opts={}){
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
  const uid=opts.id||u.id||"";
  const meta=[ggChip({...u,id:uid}),u.city?`<span>${icon("pin")}${esc(u.city)}</span>`:"",
    u.created_at?`<span>${icon("clock")}Joined ${fmtDate(u.created_at)}</span>`:"",
    opts.missions!==undefined?`<span>${icon("zap")}${num(opts.missions)} missions completed</span>`:""].filter(Boolean).join("");
  const stat=(val,label,attrs="")=>attrs
    ?`<button type="button" class="profile-stat" ${attrs}><strong>${val}</strong><span>${label}</span></button>`
    :`<div class="profile-stat"><strong>${val}</strong><span>${label}</span></div>`;
  return `<section class="profile-shell">
  <div class="profile-cover" aria-hidden="true"><span class="cover-pattern"></span><span class="cover-chip">Grit&amp;Gigs PULSE</span><img src="/pulse/logo-mark.png?v=brand-lime-105" alt="" class="cover-mark"></div>
  <div class="profile-head">
    <div class="profile-avatar-wrap"><span class="ring profile-ring">${avatar(name,u.avatar_url||u.profile_photo||u.avatar,"lg")}</span></div>
    <div class="profile-id">
      <h1 class="profile-name">${esc(name)}${u.is_verified||u.verified?` <span class="verified" title="Verified">${icon("check")}</span>`:""}</h1>
      ${meta?`<div class="profile-meta">${meta}</div>`:""}
      <p class="profile-bio">${linkify(u.bio||"PULSE contributor")}</p>
    </div>
    <div class="profile-actions row-actions">${actions}</div>
    <div class="profile-stats" role="group" aria-label="Profile stats">
      ${stat(num(stats.posts),"Posts",`data-tab="${opts.tabGroup||"profile"}:posts"`)}
      ${stat(num(stats.followers),"Followers",uid?`data-profile-list="followers:${uid}"`:"")}
      ${stat(num(stats.following),"Following",uid?`data-profile-list="following:${uid}"`:"")}
      ${stat(gritScoreDisplay(stats.score),"GritScore",opts.own?`data-go="gritscore"`:"")}
    </div>
  </div></section>`;
}
function profileTabs(group){
  const active=state.tabs[group]||"posts";
  return `<div class="profile-tabs" role="tablist" aria-label="Profile sections">${[["posts","Posts","grid"],["missions","Missions","zap"],["about","About","user"]].map(x=>
   `<button type="button" role="tab" aria-selected="${active===x[0]}" class="${active===x[0]?"active":""}" data-tab="${group}:${x[0]}">${icon(x[2])}<span>${x[1]}</span></button>`).join("")}</div>`;
}
function profileAbout(u,chips=""){
  return `<div class="card about-card profile-about"><div class="profile-about-head"><span class="profile-about-ico">${icon("user")}</span><h3>About</h3></div><p>${linkify(u.bio||"PULSE contributor")}</p>
  ${chips?`<div class="chips">${chips}</div>`:""}</div>`;
}
function profileListModal(kind,uid){
  if(!requireAuth())return;
  const title=kind==="followers"?"Followers":"Following";
  modal(`${modalHead("Profile",title)}<div id="profileList" class="msg-people">${pulseLoader("Loading "+title.toLowerCase(),"pl-small")}</div>`,"modal-message");
  api(`/pulse/users/${uid}/${kind}`).then(r=>{
    const box=$("#profileList");if(!box)return;
    const users=asList(r.users||r);
    box.innerHTML=users.length?dedupePeople(users).map(u=>msgPersonRow({...u,avatar_url:u.avatar_url||u.profile_photo},kind==="followers"?"Follows this profile":"Followed by this profile")).join("")
      :`<p class="meta follow-empty">${kind==="followers"?"No followers yet.":"Not following anyone yet."}</p>`;
  }).catch(e=>{const box=$("#profileList");if(box)box.innerHTML=`<p class="meta follow-empty">Could not load: ${esc(e.message)}</p>`});
}
function profileBusinessMenu(){
 const tabs=[["dashboard","Dashboard","grid"],["campaigns","My Campaigns","briefcase"],["submissions","Submissions","check"],["reports","Reports","chart"],["profile","Business profile","user"],["team","Team","users"],["billing","Billing","wallet"]];
 return `<section class="card profile-business-menu" aria-label="Business menu">
  <div class="profile-business-head"><span class="profile-business-ico">${icon("briefcase")}</span>
   <div class="grow"><h3>Business</h3><p>Run campaigns and manage submissions, reports, team and billing.</p></div>
   <button class="btn small" data-go="business">Open Business</button></div>
  <div class="profile-business-grid">
   <button data-create-campaign>${icon("plus")}<span>Create Campaign</span></button>
   ${tabs.map(t=>`<button data-biz-go="${t[0]}">${icon(t[2])}<span>${t[1]}</span></button>`).join("")}
  </div></section>`;
}
function viewProfile(){
  if(!signedIn())return needLogin("Profile");
  // Lite payload + follow requests in parallel; render instantly from the
  // bootstrap identity while fresh data loads (no full-page Loading card).
  load("me","/pulse/me?lite=1");load("followRequests","/pulse/me/follow-requests");
  if(state.cache.me===undefined&&state.me){
    const b=state.me;const nm=identityName()||"Member";const parts=nm.split(" ");
    state.cache.me={user:{id:b.id||b.user?.id,first_name:parts[0]||"",last_name:parts.slice(1).join(" "),profile_photo:b.avatar||b.user?.avatar_url||b.user?.profile_photo,bio:"PULSE contributor",followers_count:state.followerIds.length,following_count:state.following.length,posts_count:state.posts.filter(p=>isMine(p)).length},
      gritScore:{score:typeof b.gritScore==="object"?b.gritScore?.score:b.gritScore,stats:{posts:state.posts.filter(p=>isMine(p)).length}},_stale:true};
  }
  if(state.cache.me===null&&state.me){const b=state.me;const nm=b.name||((b.user?.first_name||"")+" "+(b.user?.last_name||"")).trim()||"Member";const parts=nm.split(" ");
    state.cache.me={user:{id:b.id||b.user?.id,first_name:parts[0]||"",last_name:parts.slice(1).join(" "),profile_photo:b.avatar||b.user?.avatar_url,bio:"PULSE contributor",followers_count:state.followerIds.length,following_count:state.following.length,posts_count:state.posts.filter(p=>isMine(p)).length},gritScore:{score:typeof b.gritScore==="object"?b.gritScore?.score:b.gritScore,stats:{posts:state.posts.filter(p=>isMine(p)).length}},_stale:true,_error:state.cacheErr.me}}
  const gate=cacheView("me","Loading your profile.");if(gate)return head("Profile","","")+gate;
  const me=state.cache.me||{};if(me&&!me._stale&&Object.keys(me).length)state.me=me;const u=me.user||{},g=(me.gritScore&&typeof me.gritScore==="object")?me.gritScore:{};
  if(myId())load("myProfilePosts","/pulse/users/"+myId()+"/profile");
  const myPosts=asList(state.cache.myProfilePosts?.posts).length?asList(state.cache.myProfilePosts.posts):state.posts.filter(p=>isMine(p));
  const fr=state.cache.followRequests||{};const incoming=asList(fr.incoming);
  const ptab=state.tabs.profile||"posts";
  const aboutChips=`${u.city?`<span class="chip">${icon("pin")} ${esc(u.city)}</span>`:""}${asList(u.skills_offered).map(x=>`<span class="chip">Offers: ${esc(x)}</span>`).join("")}${asList(u.skills_needed).map(x=>`<span class="chip">Needs: ${esc(x)}</span>`).join("")}${u.created_at?`<span class="chip">Joined ${fmtDate(u.created_at)}</span>`:""}`;
  const tabBody=ptab==="about"?profileAbout(u,aboutChips)
    :ptab==="missions"?`<div class="card profile-missions"><span class="profile-about-ico">${icon("zap")}</span><div class="grow"><h3>My missions</h3><p class="meta">Track accepted missions, submit proof and see approved earnings.</p></div><button class="btn small" data-go="mymissions">Open missions</button><button class="btn soft small" data-go="earn">Find missions</button></div>`
    :`<div class="feed profile-feed">${myPosts.length?myPosts.map(postCard).join(""):emptyState("No posts in this feed yet","Your published posts will appear here.",`<button class="btn" data-go="create">Create post</button>`)}</div>`;
  return `${profileHeader(u,{posts:g.stats?.posts??u.posts_count,followers:u.followers_count,following:u.following_count,score:g.score},
    `<button class="btn small" data-go="settings">${icon("edit")} Edit profile</button>
     <button class="btn soft small" data-share-profile="${u.id||myId()||""}">${icon("share")} Share</button>
     <label class="btn ghost small file-btn">${icon("camera")} Photo<input type="file" accept="image/*" data-avatar-upload hidden></label>
     <button class="btn ghost small" data-logout>Log out</button>`,{own:true,id:u.id||myId(),tabGroup:"profile"})}
  ${profileBusinessMenu()}
  ${followBackPromptHtml()}
  ${me._error?`<div class="card profile-error"><p>Profile refresh failed: ${esc(me._error)}</p><button class="btn soft small" data-retry="me">Retry</button></div>`:""}
  ${profileTabs("profile")}
  ${incoming.length?`<h3 class="section-title">Follow requests</h3><div class="list">${incoming.map(u=>{const nm=u.name||"Member";return `<div class="row-card">${avatar(nm,u.avatar)}<div class="grow"><h3><button class="namelink" data-user="${u.id}">${esc(nm)}</button></h3><p class="meta">Wants to follow you${u.city?" · "+esc(u.city):""}</p></div><button class="btn small" data-follow-respond="${u.id}:1">Accept</button><button class="btn ghost small" data-follow-respond="${u.id}:0">Reject</button></div>`}).join("")}</div>`:""}
  ${tabBody}`;
}
function viewUserProfile(){
  const id=state.profileUser;if(!id)return viewHome();
  if(signedIn()&&String(id)===String(myId()))return viewProfile();
  load("user:"+id,`/pulse/users/${id}/profile`);
  const gate=cacheView("user:"+id,"Loading profile.");if(gate)return head("Profile","","")+gate;
  const d=state.cache["user:"+id]||{};const u=d.user||d;const st=d.stats||{};
  const posts=asList(d.posts);
  const profUser={...u,id,follow_status:d.followStatus||st.follow_status,follows_me:d.followsMe||st.follows_me,is_following:st.is_following||d.isFollowing};
  const ptab=state.tabs.userprofile||"posts";
  const aboutChips=`${u.city?`<span class="chip">${icon("pin")} ${esc(u.city)}</span>`:""}${asList(u.skills_offered).map(x=>`<span class="chip">Offers: ${esc(x)}</span>`).join("")}${asList(u.skills_needed).map(x=>`<span class="chip">Needs: ${esc(x)}</span>`).join("")}${st.missions_completed!==undefined?`<span class="chip">${num(st.missions_completed)} missions completed</span>`:""}${d.businessProfile?`<span class="chip">${esc(d.businessProfile.brand_name||"Business")}${d.businessProfile.verification_status?" · "+esc(d.businessProfile.verification_status):""}</span>`:""}`;
  const tabBody=ptab==="about"?profileAbout(u,aboutChips)
    :ptab==="missions"?`<div class="card profile-missions"><span class="profile-about-ico">${icon("zap")}</span><div class="grow"><h3>Missions completed</h3><p class="meta">${num(st.missions_completed)} approved mission${Number(st.missions_completed||0)===1?"":"s"} on PULSE.</p></div></div>`
    :`<div class="feed profile-feed">${posts.length?posts.map(postCard).join(""):emptyState("No posts yet","This contributor has not posted yet.")}</div>`;
  return `<button class="linkbtn backlink" data-go="home">${icon("back")} Back</button>
  ${profileHeader(u,{posts:st.posts??u.posts_count??posts.length,followers:st.followers??d.followers??u.followers_count,following:st.following??d.following??u.following_count,score:gritScoreValue(d)??gritScoreValue(u)},
    signedIn()&&String(id)!==String(myId())
      ?`${followBtn(profUser,"btn small")}
        ${d.incomingRequestPending||st.incoming_request_pending?`<button class="btn small" data-follow-respond="${id}:1">Accept request</button><button class="btn ghost small" data-follow-respond="${id}:0">Reject</button>`:""}
        <button class="btn soft small" data-message-user="${id}">${icon("message")} Message</button>
        <button class="btn ghost small" data-share-profile="${id}">${icon("share")} Share</button>
        <button class="btn ghost small profile-report" data-report="user:${id}">${icon("flag")} Report</button>`
      :signedIn()?`<button class="btn small" data-go="settings">${icon("edit")} Edit profile</button><button class="btn soft small" data-share-profile="${id}">${icon("share")} Share</button>`
      :`<button class="btn small" data-auth="login">Log in to follow</button><button class="btn soft small" data-share-profile="${id}">${icon("share")} Share</button>`,
    {id,tabGroup:"userprofile",missions:st.missions_completed})}
  ${profileTabs("userprofile")}
  ${tabBody}`;
}
function prefToggle(name,ico,title,sub,on){
  return `<label class="pref-row"><span class="pref-ico">${icon(ico)}</span><span class="pref-tx"><strong>${title}</strong><span>${sub}</span></span><span class="pref-switch"><input type="checkbox" name="${name}" ${on?"checked":""} aria-label="${title}"><span class="pref-track" aria-hidden="true"><i></i></span></span></label>`;
}
function viewSettings(){
  if(!signedIn())return needLogin("Settings");
  load("meFull","/pulse/me");load("settings","/pulse/me/settings");load("kyc","/kyc/status");bizPlan();
  const gate=cacheView("meFull","Loading settings.")||cacheView("settings","Loading your preferences.");if(gate)return head("Settings","Your account","")+gate;
  const me=state.cache.meFull||{};const u=me.user||{};
  const st=state.cache.settings||me.settings||{};const nt=st.notifications||{};
  return `${head("Settings","Manage your account, privacy and preferences.","Light theme is on. Privacy and notifications are in your control.")}
  <nav class="settings-menu" aria-label="Settings sections">
   <button data-go="business"><span class="set-ico">${icon("briefcase")}</span><span class="grow">Business</span><span class="am-chev">&rsaquo;</span></button>
   ${[["set-account","Account","users"],["set-privacy","Privacy & Security","shield"],["set-notifications","Notifications","bell"],["set-language","Language","compass"],["set-payments","Payments & Wallet","wallet"],["set-help","Help & Support","help"],["set-about","About PULSE","zap"]].map(x=>`<button data-settings-go="${x[0]}"><span class="set-ico">${icon(x[2])}</span><span class="grow">${x[1]}</span><span class="am-chev">&rsaquo;</span></button>`).join("")}
  </nav>
  <div class="card" id="set-account"><div class="row-actions" style="margin-bottom:14px">${avatar(((u.first_name||"")+" "+(u.last_name||"")).trim(),u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar||identityUser()?.avatar_url||identityUser()?.profile_photo||identityUser()?.profilePhoto||identityUser()?.avatar,"lg")}
   <label class="btn ghost small file-btn">${icon("camera")} Upload profile photo<input type="file" accept="image/*" data-avatar-upload hidden></label></div>
  <form class="form" id="profileForm">
   <div class="field"><label>First name</label><input name="firstName" value="${esc(u.first_name||"")}"></div>
   <div class="field"><label>Last name</label><input name="lastName" value="${esc(u.last_name||"")}"></div>
   <div class="field"><label>City</label><input name="city" value="${esc(u.city||"")}"></div>
   <div class="field"><label>Bio</label><textarea name="bio" rows="3">${esc(u.bio||"")}</textarea></div>
   <button class="btn">Save profile</button></form></div>
  <div class="card" id="set-privacy" style="margin-top:16px"><h3>Account &amp; security</h3>
   <div class="break-row"><span>Email</span><strong>${esc(u.email||"")}</strong></div>
   <div class="break-row"><span>Role</span><strong>${esc(u.role||"USER")}</strong></div>
   ${u.created_at?`<div class="break-row"><span>Member since</span><strong>${fmtDate(u.created_at)}</strong></div>`:""}
   <div class="row-actions"><button class="btn ghost small" data-forgot>Reset password</button>
   <button class="btn ghost small" data-logout>Log out</button></div></div>
  ${kycCard()}
  <div class="card" id="set-notifications" style="margin-top:16px"><h3>Preferences &amp; support</h3><span id="set-language"></span><span id="set-payments"></span><span id="set-help"></span><form class="form" id="prefsForm">
   <div class="pref-group"><div class="pref-group-head"><span class="pref-group-ico">${icon("bell")}</span><div><strong>Notifications</strong><span>Choose what PULSE tells you about.</span></div></div>
   ${prefToggle("notifyMissions","briefcase","Mission updates","New paid missions, approvals and payouts.",(nt.missions??st.notifyMissions)!==false)}
   ${prefToggle("notifyCommunities","users","Hub updates","Posts and activity from hubs you joined.",(nt.communities??st.notifyCommunities)!==false)}
   ${prefToggle("notifyMessages","message","Messages","When someone sends you a message.",(nt.messages??st.notifyMessages)!==false)}
   ${prefToggle("notifyAccount","wallet","Account & payments","Wallet, withdrawals and account security.",(nt.account??st.notifyAccount)!==false)}</div>
   <div class="pref-group"><div class="pref-group-head"><span class="pref-group-ico">${icon("shield")}</span><div><strong>Privacy</strong><span>Control what other people can see.</span></div></div>
   ${prefToggle("publicProfile","user","Public profile","Let people find and view your profile.",st.publicProfile!==false&&st.privacy?.profileVisibility!=="private")}
   ${prefToggle("showCity","pin","Show my city","Display your city on your profile.",st.privacy?.showCity!==false)}
   ${prefToggle("showGritScore","trophy","Show my GritScore","Display your proof score on your profile.",st.privacy?.showGritScore!==false)}
   ${prefToggle("showOnlineStatus","zap","Show active status","Let people see when you are active or last seen. Turning this off also hides theirs from you.",st.privacy?.showOnlineStatus!==false)}
   ${prefToggle("showReadReceipts","check","Read receipts","Let people see Seen ticks and time. Turning this off also hides theirs from you.",st.privacy?.showReadReceipts!==false)}</div>
   <div class="field"><label>Language</label>${customSelect("language",[["en","English"],["hi","Hindi"],["ta","Tamil"],["te","Telugu"],["kn","Kannada"],["ml","Malayalam"],["mr","Marathi"],["bn","Bengali"]].map(([v,l])=>({value:v,label:l})),st.language||"en")}</div>
   <div class="field"><label>Appearance</label>${customSelect("appearance",[{value:"light",label:"Light theme",sub:"Black and lime PULSE"}], "light")}</div>
   <div class="field"><label>Default UPI ID for withdrawals</label><input name="upiId" value="${esc(st.payments?.upiId||"")}" placeholder="yourname@okbank"></div>
   <button class="btn">Save preferences</button></form>
   <div class="support-row"><span class="set-ico">${icon("help")}</span><div class="grow"><strong>${isProPlan()?"Priority support":"Standard support"}</strong>
   <span class="meta block">${isProPlan()?"Business Pro priority support is active on your account.":"Priority support is included with Business Pro."}</span></div>
   ${isProPlan()?`<span class="pro-badge">Business Pro · lower service fee</span>`:`<button class="btn soft small" data-upgrade>Upgrade</button>`}</div>
   <div class="row-actions" id="set-about"><button class="btn soft small" data-go="ask">Ask the hub</button>
   <button class="btn ghost small" data-go="notifications">Notifications</button></div></div>
  ${u.role==="ADMIN"?`<div class="card" style="margin-top:16px"><h3>Admin</h3><p style="color:var(--muted)">Review submissions, users, businesses, payments, reports and disputes.</p><button class="btn ghost" data-go="admin">Open admin</button></div>`:""}`;
}

/* ---------- Messages + notifications ---------- */
/* Messages: old Grit&Gigs two-pane design (list + chat), PULSE blue palette.
   Left: Messages head + New message pill, search pill, conversation rows.
   Right: chat head, dotted thread, gradient bubbles, pill composer. */
function msgDayLabel(x){
  const d=new Date(x);if(isNaN(d))return "";
  const today=new Date();const yest=new Date(Date.now()-864e5);
  const same=(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();
  if(same(d,today))return "Today";if(same(d,yest))return "Yesterday";
  return d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:d.getFullYear()===today.getFullYear()?undefined:"numeric"});
}
function msgClock(x){
  const d=new Date(x);if(isNaN(d))return "";
  return d.toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit"});
}
function presenceLabel(x){
  if(!x||x.presence_visible===false)return "PULSE conversation";
  if(x.online)return "Active now";
  if(!x.last_seen_at)return "PULSE conversation";
  const d=new Date(x.last_seen_at);if(isNaN(d))return "PULSE conversation";
  const mins=Math.max(1,Math.round((Date.now()-d)/60000));
  if(mins<60)return "Active "+mins+"m ago";
  if(msgDayLabel(x.last_seen_at)==="Today")return "Last seen today at "+msgClock(x.last_seen_at);
  if(msgDayLabel(x.last_seen_at)==="Yesterday")return "Last seen yesterday at "+msgClock(x.last_seen_at);
  return "Last seen "+msgDayLabel(x.last_seen_at)+" at "+msgClock(x.last_seen_at);
}
function presenceDot(x){
  if(!x||x.presence_visible===false)return "";
  if(x.online)return `<i class="msg-online-dot" aria-label="Active now"></i>`;
  if(x.last_seen_at)return `<i class="msg-offline-dot" aria-label="Not active now"></i>`;
  return "";
}
function convRow(m){
  const name=m.other_name||m.name||"Member";
  const unread=Number(m.unread_count||m.unread||0);
  const mine=String(m.sender_id||"")===String(myId());
  const last=(mine?"You: ":"")+((m.last_message||m.body||"")||(m.attachment?(m.attachment.kind==="post"?"Shared a post":m.attachment.kind==="image"?"Photo":m.attachment.kind==="video"?"Video":"File: "+(m.attachment.name||"attachment")):""));
  const on=String(state.thread||"")===String(m.other_id);
  return `<button class="msg-conv${on?" on":""}${unread?" unread":""}" data-thread="${m.other_id}" aria-current="${on}">
    <span class="msg-av-wrap">${avatar(name,m.other_avatar||m.avatar_url,"msg-av-lg")}${presenceDot(m)}</span>
    <span class="msg-conv-main"><span class="msg-conv-name">${esc(name)}</span>
    <span class="msg-conv-last">${esc(last)}</span>${m.presence_visible?`<span class="msg-presence${m.online?" on":""}">${esc(presenceLabel(m))}</span>`:""}</span>
    <span class="msg-conv-meta"><span>${esc(timeAgo(m.last_at||m.created_at))}</span>
    ${unread?`<span class="msg-badge">${num(unread)}</span>`:""}</span></button>`;
}
/* Custom PULSE reactions: original SVG marks, each in its own colour, never emoji. */
const MSG_REACTIONS=[
 ["love","Pulse Love","M12 20.5S4 15.5 4 9.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7ZM7 12h2.4l1.3-2.4 1.8 4 1.2-1.6H17","#E11D48","#FB7185","#FFF1F2","#BE123C","#FFFFFF"],
 ["grit","Grit","M12 3l7 2.6v5.2c0 4.6-3 8-7 9.7-4-1.7-7-5.1-7-9.7V5.6zM13 7l-3.4 5H12l-1 4 3.6-5.2H12z","#BFFF00","#84CC16","#F7FFE0","#4D7C0F","#111111"],
 ["wow","Wow","M12 3l1.9 5.1L19 6.5l-3.4 4.2L19 15l-5.1-1.6L12 19l-1.9-5.6L5 15l3.4-4.3L5 6.5l5.1 1.6zM12 10.2h.01","#9333EA","#C084FC","#FAF5FF","#7E22CE","#FFFFFF"],
 ["respect","Respect","M12 3l2.2 4.6L19 8.3l-3.5 3.3.9 4.9L12 14.2l-4.4 2.3.9-4.9L5 8.3l4.8-.7zM8.5 20.5c2.3-1 4.7-1 7 0","#F59E0B","#FACC15","#FFFBEB","#B45309","#111111"],
 ["funny","Funny","M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 10h.01M15.5 10h.01M8 14.5c1.2 1.8 2.6 2.6 4 2.6s2.8-.8 4-2.6M9 6.5c1-1 2-1.4 3-1.4","#F97316","#FB923C","#FFF7ED","#C2410C","#FFFFFF"],
 ["support","Support","M8.5 15.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 1a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20c1.8-1.6 4.2-2 7-1 2.8-1 5.2-.6 7 1","#2563EB","#38BDF8","#EFF6FF","#1D4ED8","#FFFFFF"]];
const reactionMeta=n=>MSG_REACTIONS.find(x=>x[0]===n)||MSG_REACTIONS[0];
const reactionStyle=n=>{const r=reactionMeta(n);return `--rc:${r[3]};--rc2:${r[4]};--rc-soft:${r[5]};--rc-dark:${r[6]};--rc-on:${r[7]}`};
const reactionIcon=n=>{const r=reactionMeta(n);
  return `<svg class="react-ico react-${r[0]}" viewBox="0 0 24 24" aria-hidden="true"><path d="${r[2]}"/></svg>`};
const reactionName=n=>(MSG_REACTIONS.find(x=>x[0]===n)||[])[1]||n;
function msgAttachmentHtml(m){
  const a=m.attachment;if(!a)return "";
  if(a.kind==="post")return `<button type="button" class="msg-post-card" data-open-post="${esc(a.postId||"")}" aria-label="Open shared post">
    ${a.mediaUrl?`<img src="${esc(a.mediaUrl)}" alt="" loading="lazy">`:`<span class="msg-post-ico">${icon("share")}</span>`}
    <span class="grow"><small>${icon("share")} Shared post · h/${esc(String(a.community||"pulse").replace(/^[rh]\//,""))}</small>
    <strong>${esc(a.title||"PULSE post")}</strong>
    ${a.excerpt?`<span class="msg-post-excerpt">${esc(a.excerpt)}</span>`:""}
    <span class="msg-post-open">by ${esc(a.author||"Member")} · Open post</span></span></button>`;
  if(!a.url)return "";
  if(a.kind==="image")return `<button type="button" class="msg-media" data-msg-media="${m.id}" aria-label="Open photo"><img src="${esc(a.url)}" alt="${esc(a.name||"Photo")}" loading="lazy"></button>`;
  if(a.kind==="video")return `<span class="msg-media video"><video src="${esc(a.url)}" controls preload="metadata" playsinline></video></span>`;
  return `<span class="msg-file"><span class="msg-file-ico">${icon("book")}</span><span class="grow"><strong>${esc(a.name||"File")}</strong><small>${a.size?num(Math.round(a.size/1024))+" KB":"File"}</small></span><button type="button" class="msg-save-btn" data-msg-save="${m.id}" aria-label="Save file">${icon("download")}<span>Save</span></button></span>`;
}
function msgReactionsHtml(m){
  const rows=asList(m.reactions);if(!rows.length)return "";
  return `<span class="msg-reactions">${rows.map(r=>`<button type="button" class="msg-reaction-chip react-${r.reaction}${r.mine?" mine":""}" style="${reactionStyle(r.reaction)}" data-msg-react="${m.id}:${r.reaction}" title="${esc(reactionName(r.reaction))}" aria-label="${esc(reactionName(r.reaction))} ${r.count}">${reactionIcon(r.reaction)}<b>${num(r.count)}</b></button>`).join("")}</span>`;
}
function findThreadMsg(id){
  const d=state.cache["thread:"+state.thread]||{};
  return asList(d.messages||d).find(m=>String(m.id)===String(id))||null;
}
function closeMsgMenu(){document.querySelector(".msg-menu")?.remove()}
function openMsgMenu(id,x,y){
  const m=findThreadMsg(id);if(!m)return;
  closeMsgMenu();
  const menu=document.createElement("div");menu.className="msg-menu";menu.setAttribute("role","menu");
  menu.innerHTML=`<div class="msg-reaction-bar">${MSG_REACTIONS.map(r=>{
      const mine=asList(m.reactions).some(x=>x.reaction===r[0]&&x.mine);
      return `<button type="button" class="msg-reaction-btn react-${r[0]}${mine?" mine":""}" style="${reactionStyle(r[0])}" data-msg-react="${m.id}:${r[0]}" title="${r[1]}" aria-label="React ${r[1]}">${reactionIcon(r[0])}<span>${r[1].replace("Pulse ","")}</span></button>`}).join("")}</div>
    <button type="button" data-msg-reply="${m.id}">${icon("reply")} Reply</button>
    ${m.body?`<button type="button" data-msg-copy="${m.id}">${icon("copy")} Copy</button>`:""}
    <button type="button" data-msg-forward="${m.id}">${icon("forward")} Forward</button>
    ${m.attachment?.url?`<button type="button" data-msg-save="${m.id}">${icon("download")} Save</button>`:""}`;
  document.body.appendChild(menu);
  const w=menu.offsetWidth,h=menu.offsetHeight;
  menu.style.left=Math.max(10,Math.min(x,innerWidth-w-10))+"px";
  menu.style.top=Math.max(10,Math.min(y,innerHeight-h-10))+"px";
  menu.querySelector(".msg-reaction-btn")?.focus();
}
async function saveMsgAttachment(m){
  const a=m?.attachment;if(!a?.url)return;
  try{
    const r=await fetch(a.url);if(!r.ok)throw new Error("download failed");
    const blob=await r.blob();const obj=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=obj;link.download=a.name||"pulse-attachment";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(obj),10000);toast("Saved");
  }catch(e){window.open(a.url,"_blank","noopener")}
}
function msgMediaModal(m){
  const a=m.attachment;if(!a)return;
  modal(`${modalHead(a.kind==="video"?"Video":"Photo",a.name||"Attachment")}
    <div class="msg-media-full">${a.kind==="video"?`<video src="${esc(a.url)}" controls autoplay playsinline></video>`:`<img src="${esc(a.url)}" alt="${esc(a.name||"Photo")}">`}</div>
    <button class="btn msg-media-save" data-msg-save="${m.id}">${icon("download")} Save / Download</button>`,"modal-media");
}
async function reactToMsg(id,reaction){
  const r=await post(`/pulse/messages/${id}/react`,{reaction});
  const m=findThreadMsg(id);if(m)m.reactions=r.reactions||[];
  closeMsgMenu();render();
}
function forwardModal(id){
  const convs=asList(state.cache.messages?.conversations||state.cache.messages);
  const seen=new Set();const rows=[];
  convs.forEach(c=>{const oid=c.other_id||c.user_id;if(oid&&String(oid)!==String(state.thread)&&!seen.has(String(oid))){seen.add(String(oid));rows.push(c)}});
  modal(`${modalHead("Forward","Forward message")}
    <p class="meta">Choose who receives this message.</p>
    <div class="msg-people" id="forwardList">${rows.length?rows.map(c=>`<div class="msg-person">${avatar(c.other_name||"Member",c.other_avatar)}
      <div class="grow"><strong>${esc(c.other_name||"Member")}</strong><span>Conversation</span></div>
      <button class="btn small" data-forward-to="${id}:${c.other_id||c.user_id}">Forward</button></div>`).join(""):`<div class="sk-list" aria-label="Loading people">${`<div class="sk-card sk-row"><span class="sk-avatar"></span><span class="sk-lines">${skLine("w45")}${skLine("w70")}</span></div>`.repeat(3)}</div>`}</div>`,"modal-message");
  const fill=path=>api(path).then(r=>{
    const box=$("#forwardList");if(!box)return;
    const users=asList(r.users||r).filter(u=>String(u.id)!==String(myId())&&String(u.id)!==String(state.thread)&&!seen.has(String(u.id)));
    users.forEach(u=>seen.add(String(u.id)));
    if(users.length)box.insertAdjacentHTML("beforeend",users.map(u=>{
      const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
      return `<div class="msg-person">${avatar(name,u.avatar_url||u.profile_photo||u.avatar)}
      <div class="grow"><strong>${esc(name)}</strong><span>PULSE member</span></div>
      <button class="btn small" data-forward-to="${id}:${u.id}">Forward</button></div>`}).join(""));
    if(!box.querySelector("[data-forward-to]"))box.innerHTML=`<p class="meta follow-empty">No one to forward to yet. Follow someone first.</p>`;
  }).catch(()=>{});
  fill("/pulse/me/followers");fill("/pulse/me/following");
}
/* Share inside PULSE: choose conversations / followers / following and
   send the post as a card into Messages. Copy link stays as a fallback. */
let shareState=null;
function shareSheet(postId){
  if(!requireAuth())return;
  const post=findPost(postId);
  shareState={postId,selected:new Set(),targets:null,q:""};
  modal(`${modalHead("Share","Send in Messages")}
    ${post?`<div class="share-preview">${avatar(post.author||"Member",post.author_avatar)}
      <div class="grow"><strong>${esc(post.title||"PULSE post")}</strong>
      <span>h/${esc(String(post.community||"pulse").replace(/^[rh]\//,""))} · by ${esc(post.author||"Member")}</span></div></div>`:""}
    <div class="msg-search share-search">${icon("search")}<input id="shareSearch" type="search" placeholder="Search conversations and followers" aria-label="Search people to share with"></div>
    <div class="msg-people share-people" id="shareList">${pulseLoader("Loading people","pl-small")}</div>
    <input id="shareNote" class="share-note" maxlength="500" placeholder="Add a note (optional)" aria-label="Add a note">
    <div class="share-actions">
      <button class="btn soft" data-share-copy="${postId}">${icon("copy")} Copy link</button>
      <button class="btn" id="shareSend" data-share-send="${postId}" disabled>${icon("send")} Send</button>
    </div>`,"modal-message share-sheet");
  const loadTargets=async()=>{
    try{
      const r=await api("/pulse/share-targets"+(shareState.q?"?q="+encodeURIComponent(shareState.q):""));
      if(!shareState||shareState.postId!==postId)return;
      shareState.targets=asList(r.targets||r);renderShareList();
    }catch(e){const box=$("#shareList");if(box)box.innerHTML=`<p class="meta follow-empty">${esc(e.message||"Could not load people.")}</p>`}
  };
  loadTargets();
  const input=$("#shareSearch");let timer=null;
  input?.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>{if(shareState){shareState.q=input.value.trim();loadTargets()}},250)});
  setTimeout(()=>input?.focus(),60);
}
function renderShareList(){
  const box=$("#shareList");if(!box||!shareState)return;
  const rows=shareState.targets||[];
  box.innerHTML=rows.length?rows.map(u=>{
    const on=shareState.selected.has(String(u.id));
    return `<div class="msg-person share-person${on?" on":""}">${avatar(u.name||"Member",u.avatar)}
      <div class="grow"><strong>${esc(u.name||"Member")}</strong><span>${esc(u.source||"PULSE member")}</span></div>
      <button class="btn small ${on?"":"soft"}" data-share-to="${u.id}" aria-pressed="${on}">${on?icon("check")+" Selected":"Select"}</button></div>`;
  }).join(""):`<p class="meta follow-empty">No conversations or followers yet. Follow someone first, then share posts with them here.</p>`;
  const send=$("#shareSend");if(send){const n=shareState.selected.size;
    send.disabled=!n;send.innerHTML=`${icon("send")} Send${n?" to "+n:""}`;}
}
async function openPostById(id){
  closeModal();
  let post=findPost(id);
  if(!post){try{post=await api("/pulse/posts/"+id);
    if(post&&post.id){state.posts=[post,...state.posts.filter(x=>String(x.id)!==String(id))]}}catch(e){toast(e.message||"Post not found");return}}
  state.community=null;state.sort="hot";go("home");
  setTimeout(()=>{const el=document.querySelector(`[data-post="${CSS.escape(String(id))}"]`);
    if(el){el.scrollIntoView({behavior:"smooth",block:"center"});el.classList.add("post-flash");
      setTimeout(()=>el.classList.remove("post-flash"),1800)}},120);
}
function openThread(userId){
  if(!requireAuth())return;
  closeModal();closeMsgMenu();
  state.thread=userId;state.view="messages";state.msgReply=null;state.msgAttach=null;state.msgDraft="";
  const conv=asList(state.cache.messages?.conversations||state.cache.messages).find(m=>String(m.other_id)===String(userId));
  if(conv&&Number(conv.unread_count||0)>0){state.unread.messages=Math.max(0,state.unread.messages-Number(conv.unread_count));conv.unread_count=0}
  post("/pulse/messages/read",{recipientId:userId}).then(r=>{if(r?.unreadMessages!==undefined){state.unread.messages=Number(r.unreadMessages);renderChrome()}}).catch(()=>{});
  invalidate("thread:"+userId);
  render();window.scrollTo({top:0});
  setTimeout(()=>document.querySelector(".msg-composer textarea")?.focus(),60);
}
function threadPane(){
  const id=state.thread;
  if(!id)return `<div class="msg-empty"><span class="msg-empty-ico">${icon("message")}</span>
    <b>Your messages</b><p>Select a conversation, or start a new message.</p>
    <button class="msg-new-btn" data-new-message>${icon("plus")} New message</button></div>`;
  load("thread:"+id,`/pulse/messages/${id}`);
  if(state.cache["thread:"+id]===undefined)
    return `<div class="msg-empty">${pulseLoader("Loading conversation")}</div>`;
  if(state.cache["thread:"+id]===null)
    return `<div class="msg-empty"><span class="msg-empty-ico">${icon("message")}</span>
      <b>Could not load</b><p>${esc(state.cacheErr["thread:"+id]||"Please try again.")}</p>
      <button class="msg-new-btn" data-retry="thread:${id}">Try again</button></div>`;
  const d=state.cache["thread:"+id]||{};
  const rows=asList(d.messages||d);
  const other=d.user||d.other||{};
  const name=other.name||((other.first_name||"")+" "+(other.last_name||"")).trim()||"Member";
  let lastDay="";
  const lastSeenId=[...rows].reverse().find(m=>String(m.sender_id||"")===String(myId())&&m.read_at)?.id;
  const bubbles=rows.map(m=>{
    const mine=String(m.sender_id||m.from_id||"")===String(myId());
    const day=msgDayLabel(m.created_at);
    const sep=day&&day!==lastDay?`<div class="msg-date-sep">${esc(day)}</div>`:"";
    lastDay=day||lastDay;
    const read=mine&&(m.read_at||m.is_read);
    const replyPreview=m.reply_to_id?`<span class="msg-quote"><strong>${String(m.reply_sender_id||"")===String(myId())?"You":esc(name)}</strong><span>${linkify(m.reply_body||(m.reply_attachment?(m.reply_attachment.kind==="image"?"Photo":m.reply_attachment.kind==="video"?"Video":"File"):"Message"))}</span></span>`:"";
    return `${sep}<div class="msg-row${mine?" mine":""}">
      ${mine?"":avatar(name,other.avatar_url||other.avatar,"msg-av-sm")}
      <div class="msg-bubble-wrap" data-msg-bubble="${m.id}">
      <button type="button" class="msg-actions-btn" data-msg-actions="${m.id}" aria-label="Message actions">${icon("more")}</button>
      <div class="msg-bubble">${m.forwarded?`<span class="msg-forwarded">${icon("forward")} Forwarded</span>`:""}${replyPreview}${msgAttachmentHtml(m)}${(m.body||m.content)?`<p>${linkify(m.body||m.content||"")}</p>`:""}
      <span class="msg-time">${esc(msgClock(m.created_at))}${mine?`<span class="msg-ticks${read?" read":""}" aria-label="${read?"Seen":"Sent"}">${icon("check")}${read?icon("check"):""}</span>`:""}</span></div>
      ${mine&&String(m.id)===String(lastSeenId)?`<span class="msg-seen">Seen ${esc(msgDayLabel(m.read_at)==="Today"?msgClock(m.read_at):msgDayLabel(m.read_at)+" at "+msgClock(m.read_at))}</span>`:""}
      ${msgReactionsHtml(m)}</div></div>`;
  }).join("");
  return `<div class="msg-head">
      <button class="msg-back" data-close-thread aria-label="Back to conversations">${icon("back")}</button>
      <button class="msg-head-id" data-user="${id}"><span class="msg-av-wrap">${avatar(name,other.avatar_url||other.avatar,"msg-av-md")}${presenceDot(other)}</span>
      <span class="msg-head-text"><strong>${esc(name)}</strong><span class="${other.online?"msg-presence on":""}">${esc(presenceLabel(other))}</span></span></button>
    </div>
    <div class="msg-thread" id="msgThread">${rows.length?bubbles:
      `<div class="msg-empty inline"><span class="msg-empty-ico">${icon("message")}</span>
       <b>No messages yet</b><p>Say hello to ${esc(name)}.</p></div>`}</div>
    ${state.msgReply?`<div class="msg-reply-bar"><span class="grow"><strong>Replying to ${esc(state.msgReply.name||"message")}</strong><span>${esc(state.msgReply.preview||"")}</span></span>
      <button type="button" class="iconbtn" data-msg-reply-cancel aria-label="Cancel reply">${icon("x")}</button></div>`:""}
    ${state.msgAttach?`<div class="msg-attach-bar">${state.msgAttach.kind==="image"?`<img src="${esc(state.msgAttach.url)}" alt="">`:`<span class="msg-file-ico">${icon(state.msgAttach.kind==="video"?"video":"book")}</span>`}
      <span class="grow"><strong>${esc(state.msgAttach.name||"Attachment")}</strong><span>Ready to send</span></span>
      <button type="button" class="iconbtn" data-msg-attach-remove aria-label="Remove attachment">${icon("x")}</button></div>`:""}
    <form class="msg-composer" data-msg-to="${id}">
      <label class="msg-attach-btn" aria-label="Attach image, video or file" title="Attach image, video or file">${icon("paperclip")}
        <input type="file" id="msgFile" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf,text/plain" hidden></label>
      <textarea name="body" maxlength="2000" rows="1" placeholder="Message ${esc(name)}..." aria-label="Message">${esc(state.msgDraft||"")}</textarea>
      <button class="msg-send" aria-label="Send message">${icon("send")}</button></form>`;
}
function viewMessages(){
  if(!signedIn())return needLogin("Messages");
  load("messages","/pulse/messages");
  const rows=asList(state.cache.messages?.conversations||state.cache.messages);
  const seen=new Set(),convs=[];
  rows.forEach(m=>{const oid=m.other_id||m.user_id||m.id;if(oid&&!seen.has(String(oid))){seen.add(String(oid));convs.push({...m,other_id:oid})}});
  const q=state.msgQuery.trim().toLowerCase();
  const shown=q?convs.filter(m=>((m.other_name||m.name||"")+" "+(m.last_message||m.body||"")).toLowerCase().includes(q)):convs;
  let list;
  if(state.cache.messages===undefined)
    list=`<div class="msg-skel" aria-label="Loading conversations">${"<div class=\"msg-skel-row\"><span class=\"msg-sk msg-sk-c\"></span><span class=\"msg-sk-lines\"><span class=\"msg-sk\"></span><span class=\"msg-sk short\"></span></span></div>".repeat(5)}</div>`;
  else if(state.cache.messages===null)
    list=`<div class="msg-list-empty"><b>Could not load</b><p>${esc(state.cacheErr.messages||"Please try again.")}</p>
      <button class="msg-new-btn" data-retry="messages">Try again</button></div>`;
  else if(shown.length)list=shown.map(convRow).join("");
  else list=`<div class="msg-list-empty"><span class="msg-empty-ico">${icon("message")}</span>
      <b>${q?"No matches":"No conversations yet"}</b>
      <p>${q?"Try a different name.":"Start a new message and search for a person."}</p>
      ${q?"":`<button class="msg-new-btn" data-new-message>New message</button>`}</div>`;
  return `<div class="msg-wrap${state.thread?" thread-open":""}">
    <section class="msg-list" aria-label="Conversations">
      <div class="msg-list-head"><h2>Messages</h2>
        <button class="msg-new-btn" data-new-message>${icon("plus")} New</button></div>
      <label class="msg-search">${icon("search")}
        <input id="msgSearch" type="search" placeholder="Search conversations" aria-label="Search conversations" value="${esc(state.msgQuery)}"></label>
      <div class="msg-convs">${list}</div>
    </section>
    <section class="msg-main" aria-label="Conversation">${threadPane()}</section>
  </div>`;
}
let notifMarking=false;
async function markAllNotificationsRead(){
  if(!signedIn()||notifMarking)return;
  if(!Number(state.unread.notifications||0))return;
  notifMarking=true;
  state.unread.notifications=0;
  Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>asList(state.cache[k]?.notifications||state.cache[k]).forEach(r=>r.is_read=true));
  renderChrome();
  try{const r=await post("/pulse/notifications/read",{all:true});
    if(r&&r.unreadNotifications!==undefined)state.unread.notifications=Number(r.unreadNotifications);
    Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>asList(state.cache[k]?.notifications||state.cache[k]).forEach(r=>r.is_read=true));
  }catch(err){/* optimistic clear stands; next bootstrap resyncs */}
  notifMarking=false;render({background:true});
}
function viewNotifications(){
  if(!signedIn())return needLogin("Notifications");
  const filter=state.tabs.notifications;
  const key="notifications:"+filter;
  load(key,"/pulse/notifications?filter="+filter);
  const tabs=tabsHtml("notifications",[["all","All"],["missions","Missions"],["communities","Hubs"],["account","Account"],["unread","Unread"]]);
  const gate=cacheView(key,"Loading notifications.");if(gate)return head("Notifications","","")+tabs+gate;
  let rows=asList(state.cache[key]?.notifications||state.cache[key]);
  if(filter==="unread")rows=rows.filter(n=>!n.is_read);
  const unread=rows.filter(n=>!n.is_read).length;
  return `${head("Notifications","Approvals, replies and payments","Tap a notification to open what it is about.")}
  ${tabs}
  <div class="act-head"><div class="act-title"><h4>Activity</h4>${unread?`<span class="act-chip">${unread} unread</span>`:""}</div>
  <button class="readall" data-notif-read>${icon("check")}<span>Mark all read</span></button></div>
  ${followBackPromptHtml()}
  ${rows.length?`<div class="ntf-card">${rows.map(n=>`<div class="ntf as-button ${n.is_read?"":"unread"}" role="button" tabindex="0" data-notif='${esc(JSON.stringify({id:n.id||"",type:n.type||"",title:n.title||"",isRead:!!n.is_read,link:n.link||n.link_url||n.url||"",targetType:n.target_type||n.targetType||"",targetId:n.target_id||n.targetId||""}))}'>
    ${notifIcon(n)}<span class="ntf-tx"><b>${esc(cleanNotifText(n.title)||"Update")}</b>
    <span class="ntf-msg">${esc(cleanNotifText(n.message||n.body||""))}</span><span class="ntf-ago">${timeAgo(n.created_at)}</span>
    ${n.type==="PULSE_HUB_JOIN_REQUEST"&&n.request_pending&&n.actor_id&&n.hub_slug?`<span class="ntf-actions"><button class="btn small" data-hub-respond="${esc(n.hub_slug)}:${n.actor_id}:1">Accept</button><button class="btn ghost small" data-hub-respond="${esc(n.hub_slug)}:${n.actor_id}:0">Reject</button></span>`
    :n.type==="PULSE_FOLLOW_REQUEST"&&n.request_pending&&n.actor_id?`<span class="ntf-actions"><button class="btn small" data-follow-respond="${n.actor_id}:1">Accept</button><button class="btn ghost small" data-follow-respond="${n.actor_id}:0">Reject</button></span>`
    :n.type==="PULSE_FOLLOW_REQUEST"&&n.actor_id&&followsMe({id:n.actor_id})&&!followStateOf({id:n.actor_id})?`<span class="ntf-actions">${followBtn({id:n.actor_id,follows_me:true},"btn small")}</span>`:""}</span>${n.is_read?"":`<span class="ntf-dot" aria-label="Unread"></span>`}</div>`).join("")}</div>`
    :emptyState(filter!=="all"?"Nothing in this tab yet":"No notifications yet",filter!=="all"?"Notifications of this kind will appear here.":"Approvals, replies and payment updates will appear here.")}`;
}
async function openNotification(n){
  if(n.id&&!n.isRead){
    Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>{
      const rows=asList(state.cache[k]?.notifications||state.cache[k]);
      rows.forEach(r=>{if(String(r.id)===String(n.id))r.is_read=true});});
    state.unread.notifications=Math.max(0,Number(state.unread.notifications||0)-1);
    render();
    try{const r=await post("/pulse/notifications/read",{id:n.id});
      if(r&&r.unreadNotifications!==undefined)state.unread.notifications=Number(r.unreadNotifications);
    }catch(err){/* keep optimistic UI; next bootstrap resyncs */}
  }
  const link=String(n.link||"");
  const ntype=String(n.type||"").toUpperCase();
  if(ntype==="WELCOME"||/welcome/i.test(String(n.title||""))){go("profile");toast("Complete your profile to get started");return}
  const type=String(n.targetType||"").toLowerCase(),id=n.targetId;
  if(type==="post"&&id){scrollToPost(id);return}
  if(type==="mission"||type==="submission"){go("mymissions");return}
  if(type==="message"||type==="user"){if(id){state.thread=id;go("messages")}else go("messages");return}
  if(type==="wallet"||type==="payment"){go("wallet");return}
  if(type==="campaign"||type==="business"){go("business");return}
  if(link){
    const um=link.match(/#\/?user[/-]([0-9a-f-]{36})/i);if(um){openUser(um[1]);return}
    const hm=link.match(/#\/?hub[/-]([a-z0-9-]+)/i);if(hm){openHub(hm[1]);return}
    const pm=link.match(/#\/?post[/-]([0-9a-f-]{36})/i);if(pm){scrollToPost(pm[1]);return}
    const m=link.match(/(home|explore|communities|ask|earn|wallet|gritscore|business|messages|notifications|profile|settings|saved|mymissions|leaderboard|admin)/);
    if(m){go(m[1]);return}
    if(/^https?:\/\//.test(link)&&link.includes(location.host)){location.href=link;return}
  }
  go("profile");
}

/* ---------- Business: campaigns, profile, team, billing ---------- */
function bizPlan(){load("bizPlan","/pulse/business/plan");return state.cache.bizPlan||null}
function isProPlan(){const p=bizPlan();return !!(p&&(p.isPro||p.tier==="pro"))}
function planKnown(){return !!bizPlan()}
/* PULSE Campaign Service Fee (brand-lime-105): tiered by total contributor
   reward budget + owner plan, charged on top to the owner. Server sends
   admin-configured tiers with the business plan; defaults mirror backend. */
const DEFAULT_FEE_TIERS=[{upTo:5000,freePct:8,proPct:5},{upTo:10000,freePct:6,proPct:4},
 {upTo:25000,freePct:5,proPct:3},{upTo:null,freePct:4,proPct:2.5}];
function feeTiers(){const t=state.cache.bizPlan?.feeTiers||state.cache.bizBilling?.feeTiers;
 return Array.isArray(t)&&t.length?t:DEFAULT_FEE_TIERS}
function feePctForBudget(totalReward,isPro){const tier=feeTiers().find(t=>t.upTo==null||totalReward<=Number(t.upTo))||feeTiers().at(-1);
 return Number(isPro?tier.proPct:tier.freePct)}
const feeTierText=isPro=>feeTiers().map(t=>Number(isPro?t.proPct:t.freePct)+"%").join(" / ");
const PLAN_FEATURES=[
 ["Create campaign","Yes","Yes"],["Publish campaigns","Limited (3 active)","More campaigns (50 active)"],
 ["Basic analytics","Yes","Yes"],["Advanced analytics","No","Yes"],
 ["Detailed research reports","No","Yes"],["Audience targeting","Basic","Advanced"],
 ["Export reports","No","Yes"],["Team members","Limited (1)","Multiple (10)"],
 ["Survey poll questions","Limited (3 questions)","Up to 50 questions"],
 ["Priority support","No","Yes"],["PULSE Campaign Service Fee (on top of rewards)","Tiered 8% / 6% / 5% / 4% by reward budget","Tiered 5% / 4% / 3% / 2.5% by reward budget"]];
function planSummaryHtml(isPro=false){
  const free=["3 active campaigns","Basic analytics","Basic audience targeting","1 team member","3 survey poll questions","Tiered PULSE Campaign Service Fee on top of rewards (8% / 6% / 5% / 4%, paid by you)"];
  const pro=["50 active campaigns","Advanced analytics + detailed reports","CSV report export","Advanced audience targeting","10 team members","Up to 50 survey poll questions","Priority support","Lower tiered PULSE Campaign Service Fee on top of rewards (5% / 4% / 3% / 2.5%, paid by you)"];
  const list=(items,ic)=>`<ul class="plan-list">${items.map(x=>`<li>${icon(ic)}<span>${x}</span></li>`).join("")}</ul>`;
  return `<div class="plan-summary">
   <div class="plan-option${isPro?"":" current"}"><div class="plan-option-head"><strong>Free</strong>${isPro?"":`<span class="plan-current-tag">Current plan</span>`}</div>
    <p class="plan-price">₹0<small>/month</small></p>
    <p class="plan-option-sub">Start and run small campaigns.</p>${list(free,"check")}</div>
   <div class="plan-option pro${isPro?" current":""}"><div class="plan-option-head"><strong>Business Pro</strong>${isPro?`<span class="plan-current-tag">Current plan</span>`:`<span class="pro-badge">Recommended</span>`}</div>
    <p class="plan-price">₹999<small>/month</small></p>
    <p class="plan-option-sub">For teams that need deeper research and more campaigns.</p>${list(pro,"zap")}</div>
  </div>`;
}
function lockedCard(title,msg){
  return `<section class="card locked-card"><div class="locked-top"><span class="locked-ico">${icon("lock")}</span>
  <div class="grow"><h3>${esc(title)} <span class="pro-badge">Business Pro · lower service fee</span></h3><p>${esc(msg)}</p></div>
  <button class="btn small" data-upgrade>Upgrade to Business Pro</button></div>
  ${planSummaryHtml(isProPlan())}
  <p class="locked-note">${isProPlan()?"Business Pro is active on your account.":"You are on the Free plan. Upgrade in Billing to unlock this feature. Basic campaign numbers stay free."}</p></section>`;
}
function csvBtn(id){
  return planKnown()&&!isProPlan()
    ? `<button class="btn ghost small" data-upgrade>${icon("lock")} CSV report · Pro</button>`
    : `<button class="btn ghost small" data-campaign-csv="${id}">${icon("download")} CSV report</button>`;
}
function bizTabs(){
  return `<div class="sortbar tabs-scroll biz-tabs" aria-label="Business sections">${[["dashboard","Dashboard"],["campaigns","My Campaigns"],["submissions","Submissions"],["reports","Reports"],["profile","Business profile"],["team","Team"],["billing","Billing"]].map(t=>
    `<button class="${state.bizTab===t[0]?"active":""}" data-biz-tab="${t[0]}">${t[1]}</button>`).join("")}</div>`;
}
function bizChartHtml(chart){
  if(!chart.length)return emptyState("No activity yet","Submissions from the last 7 days will chart here.");
  const max=Math.max(1,...chart.map(d=>Number(d.submissions||0)));
  const W=640,H=190,pad=28,bw=(W-pad*2)/chart.length;
  const bars=chart.map((d,i)=>{
    const sub=Number(d.submissions||0),app=Number(d.approved||0);
    const sh=(sub/max)*(H-70),ah=(app/max)*(H-70),x=pad+i*bw;
    return `<g><rect x="${x+6}" y="${H-44-sh}" width="${Math.max(8,bw/2-8)}" height="${sh}" rx="4" fill="#E5E7EB"></rect>
    <rect x="${x+bw/2}" y="${H-44-ah}" width="${Math.max(8,bw/2-8)}" height="${ah}" rx="4" fill="#A3A3A3"></rect>
    <text x="${x+bw/2}" y="${H-44-Math.max(sh,ah)-8}" text-anchor="middle" font-size="12" font-weight="700" fill="#737373">${sub}</text>
    <text x="${x+bw/2}" y="${H-22}" text-anchor="middle" font-size="12" fill="#64748B">${esc(d.day||"")}</text>
    <text x="${x+bw/2}" y="${H-6}" text-anchor="middle" font-size="10" fill="#64748B">${esc(String(d.date||"").slice(5))}</text></g>`;
  }).join("");
  return `<div class="card biz-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Submissions and approvals per day, last 7 days" style="width:100%;height:auto;background:transparent">
  <line x1="${pad}" y1="${H-44}" x2="${W-pad}" y2="${H-44}" stroke="#E5E7EB" stroke-width="2"></line>${bars}</svg>
  <div class="chart-legend"><span><i class="sw light"></i>Submissions</span><span><i class="sw dark"></i>Approved</span></div></div>`;
}
function bizLineHtml(chart){
  if(!chart.length)return `<p class="meta">Submissions from the last 7 days will chart here.</p>`;
  const W=560,H=180,pad=26,max=Math.max(1,...chart.map(d=>Number(d.submissions||0)));
  const pts=chart.map((d,i)=>[pad+i*(W-pad*2)/Math.max(1,chart.length-1),H-34-(Number(d.submissions||0)/max)*(H-64)]);
  const line=pts.map(p=>p.join(",")).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Campaign submissions, last 7 days" style="width:100%;height:auto;background:transparent">
  ${[0,.33,.66,1].map(f=>`<line x1="${pad}" y1="${H-34-f*(H-64)}" x2="${W-pad}" y2="${H-34-f*(H-64)}" stroke="#E5E7EB" stroke-width="1.5"></line>`).join("")}
  <polyline points="${line}" fill="none" stroke="#65A30D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>
  ${pts.map((p,i)=>`<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="#FFFFFF" stroke="#65A30D" stroke-width="3"></circle>
  <text x="${p[0]}" y="${H-12}" text-anchor="middle" font-size="11" fill="#64748B">${esc(chart[i].day||"")}</text>`).join("")}</svg>`;
}
function bizDonutHtml(ds){
  const app=Number(ds.approved||0),rej=Number(ds.rejected||0),decided=app+rej;
  const pct=ds.approval_rate!==null&&ds.approval_rate!==undefined?Number(ds.approval_rate):decided>0?Math.round(app/decided*100):0,C=2*Math.PI*54;
  return `<div class="donut-wrap"><svg viewBox="0 0 140 140" role="img" aria-label="Approval rate ${pct} percent">
  <circle cx="70" cy="70" r="54" fill="none" stroke="#E5E7EB" stroke-width="14"></circle>
  <circle cx="70" cy="70" r="54" fill="none" stroke="#EFEFEF" stroke-width="14" stroke-linecap="round"
   stroke-dasharray="${C*pct/100} ${C}" transform="rotate(-90 70 70)"></circle></svg>
  <div class="donut-center"><strong>${decided>0?pct+"%":"—"}</strong><span>${decided>0?num(app)+" of "+num(decided)+" decided approved":"No decided submissions yet"}</span></div></div>`;
}

function campaignStatusChip(c){
  const st=String(c.status||"").toUpperCase(),pay=String(c.payment_status||"").toUpperCase();
  const slots=Number(c.slots||0),approved=Number(c.approved||0);
  const completed=st==="COMPLETED"||(slots>0&&approved>=slots&&pay==="PAID");
  const label=completed?"Completed":st==="CLOSED"?"Closed":c.deadline&&new Date(c.deadline)<new Date()&&pay==="PAID"?"Ended":pay==="PAID"?"Live":pay==="PARTIAL"?"Payment partial":pay==="UNPAID"?"Draft · unpaid":st||pay||"Draft";
  const cls=label==="Live"?"live":label==="Completed"?"completed":label==="Closed"?"closed":"pending";
  return `<span class="camp-chip ${cls}"><i></i>${esc(label)}</span>`;
}
function campaignCard(c,mode="manage"){
  const slots=Number(c.slots||0),approved=Number(c.approved||0);
  const pct=slots>0?Math.min(100,Math.round(approved/slots*100)):0;
  const type=c.campaign_type||"Online";
  const stat=(label,value)=>`<div class="camp-stat"><span>${label}</span><strong>${value}</strong></div>`;
  return `<article class="camp-card">
   <div class="camp-cover">${c.cover_url?`<img src="${esc(c.cover_url)}" alt="" loading="lazy">`
     :`<span class="camp-cover-icon">${icon(type==="Survey"?"poll":type==="Field (On-site)"?"pin":type==="App Testing"?"zap":"briefcase")}</span>`}
     <span class="camp-cover-shade"></span>${campaignStatusChip(c)}
     <span class="camp-chip type">${esc(type)}</span></div>
   <div class="camp-body">
    <h3>${esc(c.name||c.title||"Campaign")}</h3>
    <p class="meta">${esc(c.location||"India")} · ${rs(c.reward_inr)} per approved slot${c.deadline?` · ends ${fmtDate(c.deadline)}`:""}</p>
    <div class="camp-progress"><div class="camp-progress-head"><span>Approved progress</span><strong>${num(approved)} / ${num(slots)} slots · ${pct}%</strong></div>
     <span class="camp-progress-bar"><i style="width:${pct}%"></i></span></div>
    <div class="camp-stats">${stat("Budget",rs(c.budget_inr))}${stat("Escrow left",rs(c.escrow_remaining!==undefined?c.escrow_remaining:(String(c.status).toUpperCase()==="CLOSED"||c.payment_status!=="PAID"?0:Math.max(0,Math.min(Number(c.escrow_inr??0),Number(c.budget_inr||0)-approved*Number(c.reward_inr||0)-Number(c.refunded_inr||0))))))}
     ${stat("Submitted",num(c.submissions))}${stat("In review",num(c.in_review))}</div>
    <p class="meta">Rewards ${rs(c.rewardTotal??Number(c.reward_inr||0)*slots)} + PULSE Campaign Service Fee ${c.platformFeePct==null?"":Number(c.platformFeePct)+"% "}${rs(c.platformFee??c.platform_fee_inr)} = total ${rs(c.totalPayable??c.budget_inr)}${Number(c.refunded_inr)?" · refunded "+rs(c.refunded_inr):""}</p>
    <div class="row-actions camp-actions">
    ${mode==="manage"&&c.is_owner!==false&&c.payment_status!=="PAID"&&c.status!=="CLOSED"
      ?`<button class="btn small" data-pay-campaign="${c.id}">${Number(c.wallet_reserved_inr||0)>0?`Pay remaining ${rs(c.razorpay_due_inr)}`:`Pay ${rs(c.budget_inr)} · wallet first`}</button>`:""}
    <button class="btn ${mode==="report"?"":"ghost"} small" data-campaign-analytics="${c.id}">${icon("chart")} Analytics</button>
    ${csvBtn(c.id)}
    ${mode==="manage"&&c.is_owner!==false&&c.payment_status==="UNPAID"&&c.status!=="CLOSED"?`<button class="btn ghost small" data-edit-campaign="${c.id}">Edit</button>`:""}
    ${mode==="manage"&&c.is_owner!==false&&c.status!=="CLOSED"&&!(slots>0&&approved>=slots)
      ?`<button class="btn ghost small danger" data-close-campaign="${c.id}">Close & refund</button>`:""}
    </div></div></article>`;
}
function viewBusiness(){
  if(!signedIn())return needLogin("For business");
  const bizTitles={dashboard:"Business Dashboard",campaigns:"My Campaigns",submissions:"Submissions",reports:"Reports",profile:"Business Profile",team:"Team",billing:"Billing"};
  const headHtml=head("Business",bizTitles[state.bizTab]||"Business Dashboard","Connecting Businesses. Empowering People. Run research campaigns, get real insights from the hub.");
  if(state.bizTab==="profile")return headHtml+bizTabs()+bizProfileView();
  if(state.bizTab==="team")return headHtml+bizTabs()+bizTeamView();
  if(state.bizTab==="billing")return headHtml+bizTabs()+bizBillingView();
  bizPlan();
  load("campaigns","/pulse/business/campaigns");load("bizSubs","/pulse/business/submissions");
  load("bizDash","/pulse/business/dashboard?days=7");
  const gate=state.bizTab==="submissions"?null:cacheView("campaigns","Loading your campaigns.");if(gate)return headHtml+bizTabs()+gate;
  const camps=asList(state.cache.campaigns),subs=asList(state.cache.bizSubs);
  const dash=state.cache.bizDash,ds=dash?.stats||{};
  const dashGate=cacheView("bizDash","Loading dashboard numbers.");
  const tab=state.bizTab;
  const campsHtml=camps.length?`<h3 class="section-title">${tab==="campaigns"?"My campaigns":"Recent campaigns"}</h3>`:"";
  return `${headHtml}${bizTabs()}
  ${tab==="dashboard"?(dashGate||`<div class="stats-grid home-stats">${statCard("briefcase","Active Campaigns",num(ds.active_campaigns),num(ds.total_campaigns)+" total")}${statCard("users","Total Submissions",num(ds.submissions),num(ds.in_review)+" in review")}${statCard("check","Approved",num(ds.approved),"Verified submissions")}${statCard("wallet","Total Spend",rs(ds.total_spend_inr),"Gross approved rewards (before platform fee)")}</div>
  ${dash?.advancedLocked?lockedCard("Advanced analytics","Campaign performance charts and approval-rate insights are Business Pro features. Basic campaign numbers above stay free."):
  `<div class="biz-panels"><section class="card biz-panel"><h3>Campaign Performance</h3>${bizLineHtml(asList(dash?.chart))}</section>
  <section class="card biz-panel approval-panel"><h3>Approval Rate</h3>${bizDonutHtml(ds)}</section></div>
  <h3 class="section-title">Last 7 days</h3>${bizChartHtml(asList(dash?.chart))}`}`):""}
  ${tab==="reports"?(dashGate||`<div class="stats-grid home-stats report-stats">${statCard("briefcase","Campaigns",num(ds.total_campaigns),num(ds.active_campaigns)+" active")}${statCard("users","Submissions",num(ds.submissions),num(ds.in_review)+" in review")}${statCard("check","Approved",num(ds.approved),"Verified results")}${statCard("wallet","Total spend",rs(ds.total_spend_inr),"Gross approved rewards")}</div>${dash?.advancedLocked?lockedCard("Advanced analytics & detailed reports","Performance charts, approval insights and detailed research reports are Business Pro features."):
  `<div class="biz-panels"><section class="card biz-panel"><h3>Campaign Performance</h3>${bizLineHtml(asList(dash?.chart))}</section>
  <section class="card biz-panel approval-panel"><h3>Approval Rate</h3>${bizDonutHtml(ds)}</section></div>
  <h3 class="section-title">Last 7 days</h3>${bizChartHtml(asList(dash?.chart))}`}
  ${camps.length?`<h3 class="section-title">Campaign reports</h3><div class="camp-cards">${camps.map(c=>campaignCard(c,"report")).join("")}</div>`:emptyState("No reports yet","Create a campaign and submissions will appear in reports here.")}`):""}
  ${tab==="dashboard"||tab==="campaigns"?`<div class="toolbar" style="margin-top:16px"><button class="btn" data-create-campaign>${icon("plus")} Create campaign</button></div>
  ${camps.length?campsHtml+`<div class="camp-cards">${camps.map(c=>campaignCard(c)).join("")}</div>`:`<div style="margin-top:16px">${emptyState("No campaigns yet","Create your first research campaign.",`<button class="btn" data-create-campaign>Create campaign</button>`)}</div>`}`:""}
  ${tab==="submissions"?(cacheView("bizSubs","Loading submissions.")||(()=>{const shown=subs.filter(s=>s.status!=="ACCEPTED");return shown.length?`<h3 class="section-title">Submissions</h3><div class="list">${shown.map(submissionRow).join("")}</div>`:emptyState("No submissions yet",subs.length?"Contributors have accepted missions but not submitted evidence yet.":"When contributors submit evidence for your campaigns, it will appear here for review.")})()):""}`;
}
const APPROVAL_CHECKS={
 "Online":[["linkOrScreenshot","Link / screenshot matches the task"],["matchesTask","Every check item covered"],["findingsClear","Findings clear and believable"]],
 "Field (On-site)":[["placeMatches","Place matches campaign"],["photoClear","Photo clear, taken on-site"],["priceVisible","Photo/detail matches the submitted observation"],["answersMatch","Every check item covered, matches photo/evidence"]],
 "Survey":[["allAnswered","Every poll question answered"],["answersRelevant","Optional note relevant, not copy-paste"],["noSpam","No spam / fake response"]],
 "App Testing":[["deviceGiven","Device given"],["stepsDone","All test steps done"],["feedbackClear","Feedback / bugs clear"],["screenshotClear","Screenshot shows the app"]]};
function surveyResultsHtml(s){
  const r=s.survey_results||s.surveyResults;if(!r)return"";
  const qs=r.questions?.length?r.questions:(r.options?.length?[{question:r.question,total:r.total,options:r.options}]:[]);
  if(!qs.length)return"";
  return `<div class="survey-results"><p class="approve-title">${icon("poll")} Survey results · ${num(r.total)} response${r.total===1?"":"s"}</p>
   ${qs.map((q,qi)=>`<div class="field-result-q"><p class="meta"><strong>${qi+1}. ${esc(q.question||"")}</strong> · ${num(q.total)} answered</p>
   ${q.options.map(o=>`<div class="survey-bar-row"><span>${esc(o.option)}</span><span class="survey-bar"><i style="width:${Math.min(100,Number(o.pct)||0)}%"></i></span><strong>${num(o.pct)}%</strong><small>${num(o.count)}</small></div>`).join("")}</div>`).join("")}</div>`;
}
function fieldResultsHtml(s){
  const r=s.field_results||s.fieldResults;if(!r||!r.questions?.length)return"";
  return `<div class="survey-results field-results"><p class="approve-title">${icon("pin")} Field results · ${num(r.total)} response${r.total===1?"":"s"}</p>
   ${r.questions.map((q,qi)=>`<div class="field-result-q"><p class="meta"><strong>${qi+1}. ${esc(q.question)}</strong> · ${num(q.total)} answered</p>
   ${q.options.map(o=>`<div class="survey-bar-row"><span>${esc(o.option)}</span><span class="survey-bar"><i style="width:${Math.min(100,Number(o.pct)||0)}%"></i></span><strong>${num(o.pct)}%</strong><small>${num(o.count)}</small></div>`).join("")}</div>`).join("")}</div>`;
}
function submissionProfile(s){
  const name=s.contributor||s.contributor_name||"Contributor",id=s.contributor_id||s.user_id;
  const gg=s.contributor_gg_id||ggIdOf({id});
  const inner=`${avatar(name,s.contributor_avatar||s.avatar_url||s.avatar)}<span class="sub-profile-copy"><strong>${esc(name)}</strong><small>View profile</small></span>`;
  return `<div class="sub-profile-wrap">${id?`<button type="button" class="sub-profile" data-user="${esc(id)}" aria-label="View ${esc(name)} profile">${inner}</button>`:`<div class="sub-profile">${inner}</div>`}${ggChip(gg)}</div>`;
}
function submissionRow(s){
  const t=missionType(s),checks=APPROVAL_CHECKS[t];
  return `<div class="row-card sub-card"><div class="grow"><h3>${esc(s.title)} ${typeBadge(s)}</h3>
  ${submissionProfile(s)}<p class="meta sub-meta">${rs(s.reward??s.reward_inr)} · ${esc(s.status)}</p>
  ${typeBriefHtml(s)}${surveyResultsHtml(s)}${fieldResultsHtml(s)}${evidenceLinks(s.evidence)}
  ${s.status==="IN_REVIEW"&&s.my_role!=="MEMBER"?`<div class="approve-box" data-approve-box="${s.id}">
    <p class="approve-title">${icon("check")} Approve checklist — tick all, then approve</p>
    ${checks.map(c=>`<label class="check-row mini"><input type="checkbox" data-approve-check="${c[0]}"><span class="check-box" aria-hidden="true">${icon("check")}</span><span class="check-tx"><strong>${c[1]}</strong></span></label>`).join("")}
    <div class="row-actions"><button class="btn small" data-review="${s.id}:1" disabled>Approve and pay</button><button class="btn ghost small" data-review="${s.id}:0">Reject</button></div>
    <p class="meta">Approve unlocks after every check. Contributor receives the full reward from escrow; the owner PULSE Campaign Service Fee was paid on top.</p></div>`:""}
  </div></div>`;
}
function bizProfileView(){
  load("bizProfile","/pulse/business/profile");
  const gate=cacheView("bizProfile","Loading business profile.");
  if(gate&&state.cacheErr.bizProfile)return `<div class="card"><h3>Set up your business profile</h3><p style="color:var(--muted)">No business profile found yet. Create one below.</p>${bizProfileForm({})}</div>`;
  if(gate)return gate;
  const b=state.cache.bizProfile?.profile||state.cache.bizProfile?.business||state.cache.bizProfile||{};
  const status=b.verification_status||b.verify_status||(b.is_verified||b.verified?"VERIFIED":"PENDING");
  return `<div class="card"><h3>Business profile</h3>
  <div class="chips" style="margin-bottom:14px"><span class="chip">Verification: ${esc(status)}</span>${b.gstin?`<span class="chip">GSTIN on file</span>`:""}</div>
  ${status!=="VERIFIED"?`<p style="color:var(--muted)">Verification is reviewed by the PULSE team. Complete every field below so review is fast.</p>`:""}
  ${bizProfileForm(b)}</div>`;
}
function bizProfileForm(b){
  return `<form class="form" id="bizProfileForm">
   <div class="field"><label>Business name</label><input name="name" required value="${esc(b.brand_name||b.name||b.business_name||"")}"></div>
   <div class="field"><label>Category</label><input name="category" value="${esc(b.category||"")}" placeholder="Retail, fintech, D2C..."></div>
   <div class="field"><label>Website</label><input name="website" type="text" inputmode="url" autocomplete="off" value="${esc(b.website||"")}" placeholder="example.in"></div>
   <div class="field"><label>City</label><input name="city" value="${esc(b.city||"")}"></div>
   <div class="field"><label>GSTIN (optional)</label><input name="gstin" value="${esc(b.gstin||"")}"></div>
   <div class="field"><label>About</label><textarea name="description" rows="3">${esc(b.description||b.about||"")}</textarea></div>
   <button class="btn">Save business profile</button></form>`;
}
const TEAM_ROLE_COPY={MEMBER:["Member","View campaigns and submissions"],
 REVIEWER:["Reviewer","Review and approve submissions"],
 ADMIN:["Admin","Manage team, campaigns and billing"],OWNER:["Owner","Full business access"]};
function teamRoleChip(role){const c=TEAM_ROLE_COPY[String(role||"MEMBER").toUpperCase()]||TEAM_ROLE_COPY.MEMBER;
 return `<span class="team-role-chip">${esc(c[0])}</span>`}
function bizTeamView(){
  bizPlan();
  load("bizTeam","/pulse/business/team");const gate=cacheView("bizTeam","Loading team.");if(gate)return gate;
  const data=state.cache.bizTeam||{};
  const rows=asList(data.team||data.members||data);
  const invites=asList(data.invites);
  const members=rows.filter(m=>String(m.role||"").toUpperCase()!=="OWNER").length;
  const limit=Number(data.teamLimit||(isProPlan()?10:1));
  const used=members+invites.length; /* owner seat never counts: Free = 1 invited teammate */
  const full=used>=limit;
  const isOwner=data.isOwner!==false;
  return `${full&&!isProPlan()?lockedCard("Multiple team members","Free includes 1 invited teammate (owner not counted), including pending invites. Business Pro includes up to 10 invited teammates."):""}
  <section class="card team-shell">
   <div class="team-head"><div><div class="eyebrow">Business team</div>
    <h3>Work together on PULSE <span class="pro-badge">${isProPlan()?"Business Pro":"Free"}</span></h3>
    <p class="meta">${num(used)} of ${num(limit)} invited teammate seat${limit===1?"":"s"} used, including pending invites. Owner is not counted.</p></div>
    ${isOwner?`<button class="btn team-invite-jump" data-scroll-team-invite>${icon("plus")} Invite teammate</button>`:""}<span class="team-seat-ring" aria-label="${num(used)} of ${num(limit)} seats used"><strong>${num(used)}/${num(limit)}</strong><small>seats</small></span></div>
   <div class="team-seat-bar"><i style="width:${Math.min(100,limit?used/limit*100:0)}%"></i></div>
   <h4 class="team-section-title">${icon("users")} Team members</h4>
   <div class="list">${rows.length?rows.map(m=>{const name=m.name||((m.first_name||"")+" "+(m.last_name||"")).trim()||m.email||"Member";
     const role=String(m.role||"MEMBER").toUpperCase();
     return `<div class="row-card team-row">${avatar(name,m.avatar_url||m.avatar)}<div class="grow"><h3>${esc(name)} ${teamRoleChip(role)}</h3>
      <p class="meta">${esc(m.email||"")} · ${esc((TEAM_ROLE_COPY[role]||TEAM_ROLE_COPY.MEMBER)[1])}</p></div>
      ${isOwner&&role!=="OWNER"?`<button class="btn ghost small" data-remove-team="${m.user_id||m.id}">Remove</button>`:""}</div>`}).join("")
     :`<p class="meta">No team members yet. Send an email invite below.</p>`}</div>
   ${invites.length?`<h4 class="team-section-title">${icon("send")} Pending invites</h4>
   <div class="list">${invites.map(i=>{const role=String(i.role||"MEMBER").toUpperCase();
     return `<div class="row-card team-row invite-row"><span class="invite-avatar">${icon("send")}</span>
      <div class="grow"><h3>${esc(i.email)} ${teamRoleChip(role)} <span class="invite-pending">Pending</span></h3>
      <p class="meta">Invite emailed${i.lastSentAt?" "+timeAgo(i.lastSentAt):""} · expires ${fmtDate(i.expiresAt)} · they join only after accepting</p></div>
      <div class="row-actions"><button class="btn soft small" data-resend-invite="${i.id}">Resend</button>
      <button class="btn ghost small" data-cancel-invite="${i.id}">Cancel</button></div></div>`}).join("")}</div>`:""}
   ${isOwner?`<form class="form team-invite-form" id="teamForm">
    <div class="team-invite-copy"><span class="invite-avatar">${icon("plus")}</span><div>
     <h4>Invite by email</h4><p class="meta">They get a secure Grit&amp;Gigs PULSE email and must accept before joining. Link expires in 7 days.</p></div></div>
    <div class="field"><label>Teammate email</label><input name="email" type="email" required placeholder="teammate@company.com"></div>
    <div class="field"><label>Role</label>${customSelect("role",[{value:"MEMBER",label:"Member",sub:"View campaigns and submissions"},{value:"ADMIN",label:"Admin",sub:"Manage team, campaigns and billing"},{value:"REVIEWER",label:"Reviewer",sub:"Review and approve submissions"}],"MEMBER")}</div>
    <button class="btn" ${full?"disabled":""}>${full?"Team limit reached":"Send email invite"}</button></form>`
   :`<p class="meta team-member-note">Only the business owner can invite or remove team members.</p>`}
  </section>`;
}
let teamInviteToken=null;
function clearTeamInvite(){teamInviteToken=null;try{sessionStorage.removeItem("pulse_team_invite")}catch(e){}
 const q=new URLSearchParams(location.search);if(q.has("team_invite")){q.delete("team_invite");
  history.replaceState(null,"",location.pathname+(q.toString()?"?"+q:"")+location.hash)}}
async function openTeamInvite(token){
  teamInviteToken=token;
  try{sessionStorage.setItem("pulse_team_invite",token)}catch(e){}
  modal(`<div class="invite-hero"><img src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE">
    <div class="eyebrow">Team invitation</div><h2>Opening your invite</h2></div>${pulseLoader("Checking invite")}`,"modal-invite");
  try{
    const d=await api("/pulse/business/team/invite/"+encodeURIComponent(token));
    const i=d.invite||{};const role=String(i.role||"MEMBER").toUpperCase();
    const roleCopy=TEAM_ROLE_COPY[role]||TEAM_ROLE_COPY.MEMBER;
    let actions="";
    if(i.status!=="PENDING")actions=`<div class="invite-state">${icon("check")}<strong>This invite is ${esc(String(i.status).toLowerCase())}</strong>
      <p>${i.status==="ACCEPTED"?"You can open the Business dashboard now.":"Ask the business owner to send a fresh invite if you still need access."}</p></div>
      <button class="btn invite-main" data-invite-open-business>Open Business</button>`;
    else if(!signedIn())actions=`<p class="invite-note">Sign in or create an account with <strong>${esc(i.email)}</strong>, then accept here.</p>
      <div class="invite-actions"><button class="btn" data-auth="login" data-auth-email="${esc(i.email)}">Log in to accept</button>
      <button class="btn soft" data-auth="signup" data-auth-email="${esc(i.email)}">Create account</button></div>${googleBtn("invite-google")}`;
    else if(d.emailMatches===false)actions=`<div class="invite-state warn">${icon("lock")}<strong>Different account signed in</strong>
      <p>This invite was sent to <strong>${esc(i.email)}</strong>, but you are signed in as ${esc(d.signedInEmail||"another account")}. Log out and sign in with the invited email.</p></div>
      <button class="btn invite-main" data-logout>Log out and switch account</button>`;
    else actions=`<div class="invite-actions"><button class="btn" data-team-invite-respond="accept">${icon("check")} Accept and join</button>
      <button class="btn ghost" data-team-invite-respond="decline">Decline</button></div>
      <p class="invite-note">Nothing changes until you accept.</p>`;
    modal(`<div class="invite-hero"><img src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE">
      <div class="eyebrow">Team invitation</div>
      <h2>Join ${esc(i.brandName||"this business")}</h2>
      <p>${esc(i.inviterName||"A business owner")} invited <strong>${esc(i.email||"you")}</strong> to work together on PULSE.</p></div>
     <div class="invite-role"><span class="invite-avatar">${icon("users")}</span><div class="grow">
      <small>Your role</small><strong>${esc(roleCopy[0])}</strong><p>${esc(roleCopy[1])}</p></div>
      ${teamRoleChip(role)}</div>
     <div class="invite-meta"><span>${icon("clock")} Expires ${fmtDate(i.expiresAt)}</span><span>${icon("shield")} Secure one-time link</span></div>
     ${actions}`,"modal-invite");
  }catch(err){
    modal(`<div class="invite-hero"><img src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE">
      <div class="eyebrow">Team invitation</div><h2>Invite unavailable</h2>
      <p>${esc(err.message||"This invite link is invalid.")}</p></div>
     <button class="btn invite-main" data-close>Continue to PULSE</button>`,"modal-invite");
  }
}
function bizBillingView(){
  load("bizBilling","/pulse/business/billing");const gate=cacheView("bizBilling","Loading billing.");if(gate)return gate;
  const b=state.cache.bizBilling||{};
  const sub=b.subscription||{};
  const isPro=!!(b.isPro||b.planTier==="pro"||sub.plan);
  const invoices=asList(b.ledger||b.invoices||b.payments||b.transactions);
  const proPrice=Number(b.proPrice||b.plans?.pro||999);
  const table=asList(b.featureTable).length?b.featureTable
    :PLAN_FEATURES.map(x=>({feature:x[0],free:x[1],businessPro:x[2]}));
  const cell=v=>v==="Yes"?`<span class="plan-yes">${icon("check")} Yes</span>`:v==="No"?`<span class="plan-no">${icon("x")} No</span>`:esc(v);
  return `<div class="stats-grid">
   <div class="stat"><span>Current plan</span><strong>${isPro?"Business Pro":"Free"}</strong>
    <small class="stat-sub">${isPro?esc(String(sub.plan||"pro").toUpperCase())+" · until "+fmtDate(sub.expires_at):"No subscription"}</small></div>
   <div class="stat"><span>Plan status</span><strong>${isPro?"Active":"Free"}</strong></div>
   <div class="stat"><span>Wallet balance</span><strong title="${rs(walletBalance()??b.walletBalance)}">${rs(walletBalance()??b.walletBalance)}</strong><small class="stat-sub">Same wallet as Earn and Wallet</small></div>
   <div class="stat"><span>Support</span><strong>${isPro?"Priority":"Standard"}</strong></div></div>
  <div class="card plan-card" style="margin-top:16px"><div class="plan-head"><div><h3>Free vs Business Pro</h3>
   <p class="plan-intro">Free is for starting small. Business Pro (${rs(proPrice)}/month, paid from wallet) unlocks advanced analytics, detailed reports, CSV export, advanced targeting, more campaigns and team members, priority support and a lower tiered PULSE Campaign Service Fee on top of rewards (Free 8% / 6% / 5% / 4%, Business Pro 5% / 4% / 3% / 2.5% by reward budget; contributors always receive the full reward).</p></div>
   ${isPro?`<span class="pro-badge big">${icon("zap")} Business Pro active</span> <button class="btn soft" data-subscription="pro">Renew / extend · ${rs(proPrice)}</button>`
     :`<button class="btn" data-subscription="pro">Upgrade to Business Pro · ${rs(proPrice)}/month</button>`}</div>
   ${planSummaryHtml(isPro)}
   <div class="plan-table-wrap"><table class="plan-table"><thead><tr><th>Feature</th>
   <th class="${isPro?"":"plan-current"}">Free · ₹0/month${isPro?"":" · current"}</th>
   <th class="${isPro?"plan-current":""}">Business Pro · ₹999/month${isPro?" · current":""}</th></tr></thead>
   <tbody>${table.map(r=>`<tr><td><strong>${esc(r.feature)}</strong></td><td class="${isPro?"":"plan-current-cell"}">${cell(r.free)}</td><td class="${isPro?"plan-current-cell":""}">${cell(r.businessPro)}</td></tr>`).join("")}</tbody></table></div>
   <p class="meta">Publish limit counts active published campaigns. Drafts stay free to create.</p></div>
  ${invoices.length?`<h3 class="section-title">Billing history</h3><div class="list">${invoices.map(x=>`<div class="row-card"><div class="grow">
    <h3>${esc(moneyText(x.note||x.description||String(x.kind||x.type||"Payment").replace(/_/g," ")))}</h3><p class="meta">${Number(x.amount??x.amount_inr??0)<0?"-":"+"}${rs(Math.abs(Number(x.amount??x.amount_inr??0)))}${x.method?" · "+esc(x.method):""} · ${fmtDate(x.created_at)}</p></div></div>`).join("")}</div>`
    :`<div style="margin-top:16px">${emptyState("No billing history yet","Campaign payments and subscription charges will appear here.")}</div>`}`;
}
function loadRazorpayCheckout(){
  return new Promise((res,rej)=>{if(window.Razorpay)return res();
    const sc=document.createElement("script");sc.src="https://checkout.razorpay.com/v1/checkout.js";
    sc.onload=res;sc.onerror=()=>rej(new Error("Razorpay checkout could not load. Check connection and try again."));
    document.head.appendChild(sc)});
}
function addMoneyModal(){
  if(!requireAuth())return;
  modal(`${modalHead("Wallet","Add money")}
  <form class="form" id="topupForm">
   <div class="topup-presets" role="group" aria-label="Amount presets">
    ${[100,500,1000,5000].map(a=>`<button type="button" class="topup-preset${a===500?" active":""}" data-topup-preset="${a}">${rs(a)}</button>`).join("")}
   </div>
   <div class="field"><label>Amount (₹)</label>
    <input name="amount" type="number" inputmode="numeric" min="1" max="100000" step="1" value="500" required></div>
   <p class="meta topup-note">Pay securely with UPI, card or netbanking via Razorpay. Money is added to your PULSE wallet after payment is captured and verified.</p>
   <p class="topup-error" id="topupError" role="alert" hidden></p>
   <button class="btn topup-submit" type="submit">Pay with Razorpay</button>
  </form>`,"modal-topup");
  document.querySelector('#topupForm input[name="amount"]')?.focus();
}
function topupError(msg){
  const e=document.getElementById("topupError");
  if(e){e.textContent=msg;e.hidden=!msg}
  const b=document.querySelector("#topupForm .topup-submit");if(b)b.disabled=false;
}
async function submitTopup(form){
  const amount=Math.round(Number(new FormData(form).get("amount")));
  if(!Number.isFinite(amount)||amount<1||amount>100000){topupError("Enter an amount between ₹1 and ₹1,00,000.");return}
  topupError("");
  const btn=form.querySelector(".topup-submit");if(btn)btn.disabled=true;
  let orderId="";
  try{
    const r=await post("/credits/create-order",{amount});
    orderId=r.order?.id||r.orderId||"";
    if(!orderId||!r.key)throw new Error("Payment order could not be created. Please try again.");
    await loadRazorpayCheckout();
    new window.Razorpay({key:r.key,order_id:orderId,amount:amount*100,currency:"INR",
      name:"Grit&Gigs PULSE",description:"Wallet top-up",theme:{color:"#262626"},
      modal:{ondismiss:()=>topupError("Payment cancelled. No money was added — you can try again.")},
      handler:async resp=>{
        try{
          await post("/credits/verify-payment",{razorpayOrderId:resp.razorpay_order_id,
            razorpayPaymentId:resp.razorpay_payment_id,razorpaySignature:resp.razorpay_signature});
        }catch(e){
          const chk=await api("/credits/check-order/"+encodeURIComponent(orderId)).catch(()=>null);
          if(chk?.status!=="COMPLETED"){topupError(e.message||"Payment verification failed. If money was debited, it will be credited after verification.");return}
        }
        clearDraftsFor(form);
        closeModal();invalidate("me","wallet");state.walletTx=null;render();
        toast(rs(amount)+" added to your wallet");
      }}).on("payment.failed",resp=>{
        topupError(resp?.error?.description||"Payment failed. No money was added — please try again.");
      }).open();
  }catch(e){topupError(e.message||"Payment could not start. Please try again.")}
}
async function payCampaign(id,method){
  try{
    const r=await post(`/pulse/campaigns/${id}/pay`,method?{method}:{});
    if(r.paid){toast(r.walletUsed?`Campaign paid from wallet (${rs(r.walletUsed)}) and live`:"Campaign paid and live");
      invalidate("campaigns","bizBilling","bizDash","bizPlan","wallet","me");render();return}
    if(r.walletUsed)toast(`Wallet ${rs(r.walletUsed)} used. Pay remaining ${rs(r.razorpayAmount??r.amount)} with Razorpay.`);
    await loadRazorpayCheckout();
    new window.Razorpay({key:r.keyId,order_id:r.orderId,amount:Math.round((r.razorpayAmount??r.amount)*100),currency:"INR",name:"Grit&Gigs PULSE",description:"Campaign escrow payment",
      modal:{ondismiss:async()=>{
        try{const c=await post(`/pulse/campaigns/${id}/pay/cancel`,{});
          toast(c.walletRefunded?`Payment cancelled. Wallet ${rs(c.walletRefunded)} returned.`:"Payment cancelled.");
        }catch(e){toast(e.message||"Payment cancelled. Wallet amount stays reserved; retry payment or close the campaign.")}
        invalidate("campaigns","bizBilling","bizDash","bizPlan","wallet","me");render();
      }},
      handler:async resp=>{try{await post("/pulse/payments/verify",{campaignId:id,razorpayOrderId:resp.razorpay_order_id,razorpayPaymentId:resp.razorpay_payment_id,razorpaySignature:resp.razorpay_signature});
        toast("Payment verified, campaign live");invalidate("campaigns","bizBilling","bizDash","bizPlan","wallet","me");render()}catch(e){toast(e.message)}}})
      .on("payment.failed",resp=>toast(resp?.error?.description||"Payment failed. You can retry from Business.")).open();
  }catch(e){toast(e.message)}
}

/* ---------- Admin ---------- */
const ADMIN_TABS=[["dashboard","Dashboard","/pulse/admin/overview"],["users","Users","/pulse/admin/users"],
 ["hubs","Hubs","/pulse/admin/hubs"],["posts","Posts","/pulse/admin/posts"],["reports","Reports","/pulse/admin/reports"],
 ["missions","Missions","/pulse/admin/missions"],["campaigns","Campaigns","/pulse/admin/campaigns"],
 ["submissions","Submissions","/pulse/admin/submissions"],["payments","Payments","/pulse/admin/payments"],
 ["withdrawals","Withdrawals","/pulse/admin/withdrawals"],["plans","Businesses & Plans","/pulse/admin/plans"],
 ["disputes","Disputes","/pulse/admin/disputes"],["audit","Audit","/pulse/admin/audit-logs"]];
const adminChip=s=>`<span class="admin-chip ${String(s||"").toLowerCase().replace(/[^a-z]+/g,"-")}">${esc(String(s||"—").replace(/_/g," "))}</span>`;
function adminDashboard(o){
  const c=o.commission||{};
  const cards=[
    statCard("users","Users",num(o.users),num(o.users_7d)+" joined in 7 days"),
    statCard("users","Hubs",num(o.hubs),num(o.posts)+" active posts"),
    statCard("flag","Open reports",num(o.open_reports),num(o.open_disputes)+" open disputes"),
    statCard("briefcase","Campaigns",num(o.campaigns),num(o.active_campaigns)+" active · "+num(o.open_missions)+" open missions"),
    statCard("check","Submissions",num(o.in_review)+" in review",num(o.approved)+" approved"),
    statCard("wallet","Escrow held",rs(o.escrow_inr),"Paid in "+rs(o.paid_inr)),
    statCard("zap","Commission earned",rs(c.total_inr),"Free owner "+rs(c.free_inr)+" · Business Pro owner "+rs(c.pro_inr)+" · "+plural(c.payouts,"payout")),
    statCard("download","Payout queue",num(o.pending_withdrawals)+" pending",rs(o.pending_withdrawal_inr)+" requested"),
    statCard("shield","Businesses",num(o.businesses),num(o.businesses_pending)+" pending verification"),
    statCard("trophy","Business Pro",num(o.pro_subscriptions)+" active","Tiered service fee, lower on Pro"),
    statCard("wallet","Wallet balances",rs(o.wallet_balance_inr),"All user wallets"),
  ].join("");
  const queue=asList(o.recentWithdrawals).filter(w=>w.status==="PENDING");
  return `<div class="stats-grid admin-stats">${cards}</div>
  <section class="card admin-panel"><div class="admin-panel-head"><h3>Manual payout queue</h3>
   <button class="btn small" data-admin-tab="withdrawals">Open withdrawals</button></div>
   ${queue.length?`<div class="list">${queue.map(w=>adminRow("withdrawals",w)).join("")}</div>`
     :`<p class="meta">No pending withdrawals. New UPI payout requests will appear here.</p>`}<p class="meta withdraw-reflect-note">${icon("clock")}${WITHDRAW_REFLECT_NOTE}</p></section>
  <section class="card admin-panel"><h3>Recent money movement</h3>
   ${asList(o.recentLedger).length?`<div class="list">${asList(o.recentLedger).map(r=>adminRow("payments",r)).join("")}</div>`
     :`<p class="meta">No ledger entries yet.</p>`}</section>`;
}
function viewAdmin(){
  if(!signedIn())return needLogin("Admin");
  const tab=ADMIN_TABS.find(t=>t[0]===state.adminTab)||ADMIN_TABS[0];
  load("admin:"+tab[0],tab[2]);
  const tabs=`<div class="sortbar tabs-scroll admin-tabs">${ADMIN_TABS.map(t=>`<button class="${state.adminTab===t[0]?"active":""}" data-admin-tab="${t[0]}">${t[1]}</button>`).join("")}</div>`;
  const headHtml=head("Admin","Platform control","Real numbers, moderation, manual payouts and commission. Admin account required.");
  const gate=cacheView("admin:"+tab[0],"Loading "+tab[1].toLowerCase()+".");
  if(gate)return headHtml+tabs+gate;
  const data=state.cache["admin:"+tab[0]];
  let body="";
  if(tab[0]==="dashboard")body=adminDashboard(data||{});
  else if(tab[0]==="payments"){
    const ledger=asList(data?.ledger),pays=asList(data?.payments);
    const fee=ledger.filter(r=>r.kind==="PLATFORM_FEE").reduce((a,r)=>a+Number(r.amount_inr||0),0);
    body=`<div class="stats-grid admin-stats">${statCard("zap","Commission in ledger",rs(fee),"Tiered PULSE Campaign Service Fee, on top of rewards")}
      ${statCard("wallet","Campaign payments",num(pays.length),num(pays.filter(x=>x.status==="PAID").length)+" paid")}
      ${statCard("chart","Ledger entries",num(ledger.length),"Latest shown")}</div>
      <h3 class="section-title">Ledger</h3><div class="list">${ledger.length?ledger.map(r=>adminRow("payments",r)).join(""):emptyState("No ledger entries","Money movement will appear here.")}</div>
      <h3 class="section-title">Campaign payments</h3><div class="list">${pays.length?pays.map(r=>adminRow("campaignPayments",r)).join(""):emptyState("No campaign payments","Razorpay and wallet escrow payments will appear here.")}</div>`;
  }
  else if(tab[0]==="plans"){
    const biz=asList(data?.businesses),subs=asList(data?.subscriptions);
    const tiers=asList(data?.feeTiers).length?data.feeTiers:DEFAULT_FEE_TIERS;
    body=`<div class="stats-grid admin-stats">${statCard("shield","Businesses",num(biz.length),num(biz.filter(b=>b.verification_status==="PENDING").length)+" pending verification")}
      ${statCard("trophy","Business Pro",num(biz.filter(b=>b.plan).length)+" active","Lower tiered service fee on top")}
      ${statCard("users","Free businesses",num(biz.filter(b=>!b.plan).length),"Tiered service fee on top")}</div>
      <section class="card admin-panel"><h3>PULSE Campaign Service Fee tiers</h3>
      <p class="meta">Charged on top of contributor rewards to the campaign owner, by total reward budget. Contributors always receive the full reward. Changes apply to new campaigns only; paid campaigns keep their snapshotted percentage.</p>
      <div class="list">${tiers.map((t,i)=>`<div class="row-card admin-row"><div class="grow">
        <p class="meta">Tier ${i+1} · reward budget ${t.upTo==null?"above previous cap":"up to "+rs(t.upTo)}</p>
        <div class="camp-grid">
         <div class="field"><label>Budget cap ₹ (blank = no cap, last tier)</label><input data-fee-upto="${i}" type="number" min="0" step="1" value="${t.upTo==null?"":esc(t.upTo)}"></div>
         <div class="field"><label>Free %</label><input data-fee-free="${i}" type="number" min="0" max="50" step="0.01" value="${esc(t.freePct)}"></div>
         <div class="field"><label>Business Pro %</label><input data-fee-pro="${i}" type="number" min="0" max="50" step="0.01" value="${esc(t.proPct)}"></div>
        </div></div></div>`).join("")}</div>
      <div class="row-actions"><button class="btn small" data-save-fee-tiers>Save fee tiers</button></div></section>
      <h3 class="section-title">Businesses and plans</h3><div class="list">${biz.length?biz.map(r=>adminRow("plans",r)).join(""):emptyState("No businesses yet","Business profiles will appear here.")}</div>
      <h3 class="section-title">Subscriptions</h3><div class="list">${subs.length?subs.map(r=>adminRow("subscriptions",r)).join(""):emptyState("No subscriptions yet","Business Pro subscriptions will appear here.")}</div>`;
  }
  else{
    const rows=asList(data?.[tab[0]]||data);
    body=rows.length?`<div class="list admin-list">${rows.map(r=>adminRow(tab[0],r)).join("")}</div>`
      :emptyState("Nothing here","No "+tab[1].toLowerCase()+" to show right now.");
    if(tab[0]==="withdrawals")body=`<section class="card admin-panel admin-queue-note"><h3>Manual UPI payout queue</h3>
      <p class="meta">Pay the full amount to the UPI id from your bank/UPI app first, then tap Confirm paid. No withdrawal fee is charged. Reject returns the full amount to the user wallet.</p></section>`+body;
  }
  return `${headHtml}${tabs}${body}`;
}
function adminRow(tab,r){
  if(tab==="dashboard")return "";
  if(tab==="withdrawals"){
    const amt=Number(r.amount||0),net=r.netAmount!==undefined?Number(r.netAmount):Math.round(amt);
    return `<div class="row-card admin-row payout-row"><span class="statico">${icon("download")}</span><div class="grow">
     <h3>${rs(net)} to pay ${adminChip(r.status)}</h3>
     <p class="meta">${esc(r.user_name||"Member")} · ${esc(r.email||"")} · requested ${rs(amt)} · no withdrawal fee · ${fmtDate(r.created_at)}${r.kyc_verified?" · KYC verified":""}</p>
     ${r.upi_id?`<p class="admin-upi"><strong>UPI:</strong> <code>${esc(r.upi_id)}</code>
       <button class="btn ghost small" data-copy-upi="${esc(r.upi_id)}">Copy UPI</button></p>`
       :`<p class="meta">Bank: ${esc(r.bank_name||"")} · A/C ${esc(r.account_number||"")} · IFSC ${esc(r.ifsc_code||"")} · ${esc(r.account_name||"")}</p>`}
     ${r.status==="PENDING"?`<div class="row-actions">
       <button class="btn small" data-admin-withdraw="${r.id}:confirm">Confirm paid ${rs(net)}</button>
       <button class="btn ghost small" data-admin-withdraw="${r.id}:reject">Reject and refund</button></div>`:""}
    </div></div>`;
  }
  if(tab==="submissions")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.title)} ${adminChip(r.status)}</h3>
    ${submissionProfile(r)}<p class="meta sub-meta">${esc(r.business_name||"")} · reward ${rs(r.reward_inr??r.reward)} · escrow ${rs(r.escrow_inr)}</p>${evidenceLinks(r.evidence)}
    ${r.status==="IN_REVIEW"?`<div class="approve-box" data-approve-box="${r.id}"><p class="approve-title">${icon("check")} Approve checklist — tick all, then approve</p>${(APPROVAL_CHECKS[missionType(r)]||[]).map(c=>`<label class="check-row mini"><input type="checkbox" data-approve-check="${c[0]}"><span class="check-box" aria-hidden="true">${icon("check")}</span><span class="check-tx"><strong>${c[1]}</strong></span></label>`).join("")}<div class="row-actions"><button class="btn small" data-review="${r.id}:1" disabled>Approve and pay</button><button class="btn ghost small" data-review="${r.id}:0">Reject</button></div></div>`:""}</div></div>`;
  if(tab==="users"){const name=r.name||((r.first_name||"")+" "+(r.last_name||"")).trim()||"Member";
    return `<div class="row-card admin-row">${avatar(name,r.avatar||r.avatar_url)}<div class="grow"><h3>${esc(name)} ${adminChip(r.role||"USER")} ${r.is_active===false?adminChip("SUSPENDED"):""}</h3>
    <p class="meta">${esc(r.email||"")} · ${esc(r.city||"")} · ${num(r.posts)} posts · ${num(r.missions_completed)} missions completed${r.kyc_verified?" · KYC verified":""} · joined ${fmtDate(r.created_at)}</p>
    <div class="row-actions"><button class="btn ghost small" data-admin-user="${r.id}" data-current-role="${esc(r.role||"USER")}" data-current-status="${r.is_active===false?"SUSPENDED":"ACTIVE"}">Edit role / status</button>
    <button class="btn ghost small" data-user="${r.id}">View profile</button></div></div></div>`}
  if(tab==="hubs")return `<div class="row-card admin-row"><span class="statico">${icon("users")}</span><div class="grow">
    <h3>${esc(r.title||r.name)} <span class="meta">h/${esc(r.slug)}</span></h3>
    <p class="meta">${plural(r.members,"member")} · ${plural(r.posts,"post")} · ${esc(r.category||"")} ${esc(r.city||"")} · by ${esc(r.creator_name||"member")} · ${fmtDate(r.created_at)}</p>
    ${r.description?`<p>${linkify(r.description)}</p>`:""}
    <div class="row-actions"><button class="btn ghost small" data-admin-hub-delete="${r.id}">Delete hub</button></div></div></div>`;
  if(tab==="posts")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.title)} ${adminChip(r.status)}</h3>
    <p>${linkify(String(r.body||"").slice(0,220))}</p>
    <p class="meta">h/${esc(r.community_slug)} · ${esc(r.author_name||"")} · ${num(r.like_count)} likes · ${num(r.comments)} comments${Number(r.open_reports)?" · "+num(r.open_reports)+" open reports":""} · ${fmtDate(r.created_at)}</p>
    ${r.status!=="REMOVED"?`<div class="row-actions"><button class="btn ghost small" data-admin-post-remove="${r.id}">Remove post</button></div>`:""}</div></div>`;
  if(tab==="businesses"||tab==="plans"){
    const isPro=!!r.plan;
    return `<div class="row-card admin-row"><span class="statico">${icon("briefcase")}</span><div class="grow">
    <h3>${esc(r.brand_name||r.name||"Business")} ${adminChip(r.verification_status||"PENDING")} ${isPro?`<span class="pro-badge">Business Pro · lower service fee</span>`:`<span class="admin-chip">Free</span>`}</h3>
    <p class="meta">${esc(r.owner_name||"")} · ${esc(r.owner_email||"")} · ${esc(r.city||"")} · ${num(r.campaigns)} campaigns · commission earned ${rs(r.commission_inr)}${isPro?" · Pro until "+fmtDate(r.expires_at):""}</p>
    ${r.description?`<p>${linkify(r.description)}</p>`:""}
    <div class="row-actions"><button class="btn small" data-verify-business="${r.id}:1">Verify</button><button class="btn ghost small" data-verify-business="${r.id}:0">Reject verification</button></div></div></div>`}
  if(tab==="subscriptions")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(String(r.plan||"").toUpperCase())} ${adminChip(r.status)}</h3>
    <p class="meta">${rs(r.amount_inr)} · ${fmtDate(r.starts_at)} to ${fmtDate(r.expires_at)}</p></div></div>`;
  if(tab==="missions")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.title)} ${adminChip(r.status)} ${adminChip(r.payment_status)}</h3>
    <p class="meta">${esc(r.business_name||"")} · reward ${rs(r.reward_inr??r.reward)} · escrow ${rs(r.escrow_inr)} · ${num(r.slots_filled)}/${num(r.slots)} slots · ${plural(r.submissions,"submission")}</p>
    ${r.status!=="CLOSED"?`<div class="row-actions"><button class="btn ghost small" data-admin-close-mission="${r.id}">Close mission</button></div>`:""}</div></div>`;
  if(tab==="campaigns")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.name||r.title)} ${adminChip(r.status)} ${adminChip(r.payment_status)} ${r.is_pro?`<span class="pro-badge">Business Pro · lower service fee</span>`:`<span class="admin-chip">Free</span>`}</h3>
    <p class="meta">${esc(r.business_name||"")} · ${esc(r.owner_name||"")} · plan ${esc(r.platform_fee_plan||(r.is_pro?"pro":"free"))} · reward budget ${rs(Number(r.reward_inr||0)*Number(r.slots||0))} · PULSE Campaign Service Fee ${r.platform_fee_pct==null?"—":Number(r.platform_fee_pct)+"%"} ${rs(r.platform_fee_inr)} · total paid ${rs(r.budget_inr)} · escrow left ${rs(r.escrow_inr)} · reward ${rs(r.reward_inr)} · ${num(r.approved)} approved / ${num(r.submissions)} submissions · fee collected ${rs(r.commission_inr)}${Number(r.refunded_inr)?" · refunded "+rs(r.refunded_inr):""} · ${fmtDate(r.created_at)}</p></div></div>`;
  if(tab==="payments"||tab==="campaignPayments"){
    const amt=Number(r.amount_inr??r.amount??0);
    return `<div class="row-card admin-row"><span class="statico">${icon(r.kind==="PLATFORM_FEE"?"zap":"wallet")}</span><div class="grow">
    <h3>${esc(String(r.kind||r.method||"Payment").replace(/_/g," "))} ${r.status?adminChip(r.status):""}</h3>
    <p class="meta">${amt<0?"-":"+"}${rs(Math.abs(amt))} · ${esc(r.user_name||"Platform")} · ${esc(r.method||"")} · ${fmtDate(r.created_at)}${r.gateway_payment_id?" · "+esc(r.gateway_payment_id):""}</p>
    ${r.note?`<p class="meta tx-note">${esc(moneyText(r.note))}</p>`:""}</div></div>`}
  if(tab==="reports")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.target_type||"Report")} report ${adminChip(r.status)}</h3>
    <p>${esc(r.reason||"")}</p><p class="meta">By ${esc(r.reporter_name||"member")} · target ${esc(r.target_id||"")} · ${fmtDate(r.created_at)}${r.resolution?" · "+esc(r.resolution):""}</p>
    ${r.status==="OPEN"?`<div class="row-actions"><button class="btn small" data-resolve-report="${r.id}:remove">Remove content</button>
    <button class="btn ghost small" data-resolve-report="${r.id}:suspend_user">Suspend user</button>
    <button class="btn ghost small" data-resolve-report="${r.id}:dismiss">Dismiss</button></div>`:""}</div></div>`;
  if(tab==="disputes")return `<div class="row-card admin-row"><div class="grow"><h3>${esc(r.title||"Dispute")} ${adminChip(r.status)}</h3>
    <p>${esc(r.reason||"")}</p><p class="meta">Raised by ${esc(r.raised_by_name||"member")} · reward ${rs(r.reward_inr)} · escrow ${rs(r.escrow_inr)} · submission ${esc(r.submission_status||"")} · ${fmtDate(r.created_at)}${r.resolution?" · "+esc(r.resolution):""}</p>
    ${evidenceLinks(r.evidence)}
    ${r.status==="OPEN"?`<div class="row-actions"><button class="btn small" data-resolve-dispute="${r.id}:Upheld after review">Uphold dispute</button><button class="btn ghost small" data-resolve-dispute="${r.id}:Rejected after review">Reject dispute</button></div>`:""}</div></div>`;
  return `<div class="row-card admin-row"><div class="grow"><h3>${esc(String(r.action||"Event").replace(/_/g," "))}</h3>
    <p class="meta">${esc(r.actor_name||"")} · ${esc(r.target_type||"")} ${esc(r.target_id||"")} · ${fmtDate(r.created_at)}</p>
    ${r.detail?`<p class="meta">${esc(typeof r.detail==="string"?r.detail:JSON.stringify(r.detail))}</p>`:""}</div></div>`;
}

/* ---------- Modals: auth, report, dispute, edit, hub, analytics ---------- */
function modal(html,cls=""){$("#toast")?.classList.remove("show");$("#modalRoot").innerHTML=`<div class="modal-back" data-close-back><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;restoreDrafts($("#modalRoot"));syncApproveButtons($("#modalRoot"))}
function closeModal(){$("#modalRoot").innerHTML="";setTimeout(flushPendingRender,50);if(evLightbox.objUrl){URL.revokeObjectURL(evLightbox.objUrl);evLightbox.objUrl=null}evLightbox.seq++}
function modalHead(eyebrow,title){return `<div class="modal-head"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></div>`}
function authModal(mode,prefillEmail=""){
  const signup=mode==="signup";
  modal(`<div class="auth-hero"><div class="auth-brand"><img src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE"></div><p class="auth-tagline">Connecting Businesses. Empowering People.</p></div>${modalHead(signup?"Join PULSE free":"Grit&Gigs PULSE",signup?"Create account":"Welcome back")}<p class="auth-sub">${signup?"Complete real missions, submit proof and build your GritScore.":"Missions, hubs and your GritScore are waiting for you."}</p>${googleBtn("auth-google")}<div class="g-or"><span>or continue with email</span></div>
  ${signup?`<form class="form" id="signupForm">
    <div class="auth-name-row"><div class="field"><label>First name</label><input name="firstName" autocomplete="given-name" placeholder="First name" required></div>
    <div class="field"><label>Last name</label><input name="lastName" autocomplete="family-name" placeholder="Last name" required></div></div>
    <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" placeholder="you@example.com" required value="${esc(prefillEmail)}"></div>
    <div class="field"><label>Phone</label><input name="phone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="10" required placeholder="10-digit mobile"></div>
    <div class="field"><label>Password</label><input name="password" type="password" autocomplete="new-password" placeholder="Create a password" minlength="8" required><small class="auth-hint">8 or more characters</small></div>
    <button class="btn auth-submit">Create free account</button></form><div class="auth-switch">Already have an account? <button class="textlink" data-auth="login">Log in</button></div>`
  :`<form class="form" id="loginForm">
    <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" placeholder="you@example.com" required value="${esc(prefillEmail)}"></div>
    <div class="field"><label>Password</label><input name="password" type="password" autocomplete="current-password" placeholder="Your password" required></div>
    <button class="btn auth-submit">Log in to PULSE</button></form>
    <div class="auth-foot"><button class="textlink" data-forgot>Forgot password?</button></div>
    <div class="auth-switch">New here? <button class="textlink" data-auth="signup">Create account</button></div>`}
  <div class="auth-trust"><span>Escrow-protected rewards</span><span>Proof-based GritScore</span></div>`,"modal-auth");
}
function reportModal(targetType,targetId){
  if(!requireAuth())return;
  modal(`${modalHead("Report","Report this "+targetType)}
  <form class="form" id="reportForm" data-target-type="${esc(targetType)}" data-target-id="${esc(targetId)}">
   <div class="field"><label>Reason</label>${customSelect("reason",[{value:"spam",label:"Spam or scam"},{value:"fake",label:"Fake information or evidence"},{value:"abuse",label:"Abuse or harassment"},{value:"unsafe",label:"Unsafe or illegal"},{value:"other",label:"Other"}],"spam")}</div>
   <div class="field"><label>Details (optional)</label><textarea name="details" rows="3" placeholder="What should moderators know?"></textarea></div>
   <button class="btn">Send report</button></form>`);
}
function disputeModal(submissionId){
  if(!requireAuth())return;
  modal(`${modalHead("Dispute","Raise a dispute")}
  <p style="color:var(--muted)">Tell us what went wrong with this submission review. The PULSE team will check the evidence and escrow.</p>
  <form class="form" id="disputeForm" data-submission="${esc(submissionId)}">
   <div class="field"><label>Reason</label><textarea name="reason" rows="4" required placeholder="Example: Evidence was genuine but rejected without a note."></textarea></div>
   <button class="btn">Submit dispute</button></form>`);
}
function editPostModal(p){
  modal(`${modalHead("Edit post","Edit your post")}
  <form class="form" id="editPostForm" data-id="${p.id}">
   <div class="field"><label>Title</label><input name="title" required maxlength="140" value="${esc(p.title)}"></div>
   <div class="field"><label>Caption</label><textarea name="body" rows="4">${esc(p.body||"")}</textarea></div>
   <button class="btn">Save changes</button></form>`);
}
function communityModal(existing=null){
  if(!requireAuth())return;
  const c=existing?normCommunity(existing):{};
  modal(`${modalHead(existing?"Edit hub":"New hub",existing?"Edit hub":"Create hub")}
  <form class="form" id="communityForm" data-id="${esc(c.id||"")}">
   <div class="hub-identity-preview" id="hubIdentityPreview">
    ${c.banner_url?`<img class="hub-preview-banner" id="hubPreviewBanner" src="${esc(c.banner_url)}" alt="">`:`<span class="hub-preview-banner hub-preview-empty" id="hubPreviewBanner">Hub banner preview</span>`}
    <span class="hub-preview-avatar" id="hubPreviewAvatar">${avatar(c.title||"Hub",c.avatar_url,"lg")}</span>
   </div>
   <div class="field"><label>Hub profile pic <span class="label-opt">optional</span></label>
   ${fileDrop("hubAvatar","image/*",{icon:"camera",title:"Drop profile pic here or browse",hint:"Shown on hub cards, posts and the hub page. Square image works best."})}
   ${existing&&c.avatar_url?`<label class="check-row"><input type="checkbox" name="removeHubAvatar"> Remove current profile pic</label>`:""}</div>
   <div class="field"><label>Hub banner <span class="label-opt">optional</span></label>
   ${fileDrop("hubBanner","image/*",{icon:"camera",title:"Drop banner here or browse",hint:"Wide image shown across the top of your hub page."})}
   ${existing&&c.banner_url?`<label class="check-row"><input type="checkbox" name="removeHubBanner"> Remove current banner</label>`:""}</div>
   <div class="field"><label>Hub name</label><input name="title" required maxlength="60" value="${esc(c.title||"")}" placeholder="Example: Chennai Food Prices"></div>
   ${existing?"":`<div class="field"><label>Handle (h/...)</label><input name="slug" required maxlength="40" pattern="[a-z0-9-]{2,40}" placeholder="chennaifood"></div>`}
   <div class="field"><label>Category</label><input name="category" value="${esc(c.category||"")}" placeholder="Skills, students, local prices..."></div>
   <div class="field"><label>City</label><input name="city" value="${esc(c.city||state.me?.city||state.me?.user?.city||"")}" placeholder="Example: Chennai"></div>
   <div class="field"><label>Description</label><textarea name="description" rows="3" placeholder="What is this hub for?">${esc(c.description||"")}</textarea></div>
   <button class="btn">${existing?"Save changes":"Create hub"}</button></form>`);
}
/* Live hub identity preview (brand-lime-105): picking a pic/banner updates
   the preview header at once; removing the file restores the saved image. */
function updateHubIdentityPreview(input){
  const form=input.closest("#communityForm");if(!form)return;
  const file=input.files?.[0];
  if(input.name==="hubAvatar"){
    const box=form.querySelector("#hubPreviewAvatar");if(!box)return;
    if(file&&file.type.startsWith("image/"))box.innerHTML=`<span class="avatar lg"><img src="${URL.createObjectURL(file)}" alt=""></span>`;
    return;
  }
  if(input.name==="hubBanner"){
    const cur=form.querySelector("#hubPreviewBanner");if(!cur)return;
    if(file&&file.type.startsWith("image/")){
      const img=document.createElement("img");
      img.className="hub-preview-banner";img.id="hubPreviewBanner";img.alt="";
      img.src=URL.createObjectURL(file);cur.replaceWith(img);
    }
  }
}
function editCampaignModal(c){
  modal(`${modalHead("Campaign","Edit campaign")}
  <form class="form" id="editCampaignForm" data-id="${c.id}">
   <div class="field"><label>Campaign title</label><input name="title" required value="${esc(c.name||c.title||"")}"></div>
   <div class="field"><label>Instructions</label><textarea name="description" rows="3">${esc(c.description||"")}</textarea></div>
   <div class="field"><label>Location</label><input name="location" value="${esc(c.location||"Online")}"></div>
   <div class="field"><label>Contributors needed</label><input name="slots" type="number" min="1" max="1000" step="1" value="${esc(c.slots||"")}"></div>
   <div class="field"><label>Campaign cover image <span class="label-opt">optional</span></label>
   ${c.cover_url?`<img class="mission-detail-cover" src="${esc(c.cover_url)}" alt="">`:""}
   ${fileDrop("coverImage","image/*",{icon:"camera",title:"Drop cover image here or browse",hint:"Replace the cover shown on the mission card."})}</div>
   <button class="btn">Save changes</button></form>
  <p style="color:var(--muted)">Reward and paid budget cannot change after payment. Close the campaign to refund unused escrow.</p>`);
}
async function analyticsModal(id){
  modal(`${modalHead("Campaign analytics","")}${pulseLoader("Loading analytics")}<div class="skel" aria-hidden="true">${skeletonHtml("stats")}</div>`);
  try{
    const a=await api(`/pulse/campaigns/${id}/analytics`);
    const money=v=>v===undefined||v===null?"—":rs(v);
    const rows=[["Status",a.status],["Payment",a.paymentStatus],["Budget",money(a.budget)],
      ["Reward / slot",money(a.reward)],["Slots",a.slots],["Slots filled",a.slotsFilled],
      ["Submissions",a.totalSubmissions],["Approved",a.approved],
      ...(a.advancedLocked?[]:[["Escrow left",money(a.escrowRemaining)],["Refunded",money(a.refunded)],
        ["Spent (gross)",money(a.spent)],["Approval rate",a.approvalRate===null||a.approvalRate===undefined?"—":num(a.approvalRate)+"%"]]),
      ["Plan",a.isPro?"Business Pro":"Free"]].filter(([,v])=>v!==undefined&&v!==null&&v!=="");
    modal(`${modalHead("Campaign analytics",a.title||a.name||"Campaign")}
    <div class="stats-grid analytics-grid">${rows.map(([k,v])=>`<div class="stat analytics-stat"><span>${esc(k)}</span><strong>${typeof v==="number"?num(v):esc(v)}</strong></div>`).join("")}</div>
    ${surveyResultsHtml(a)}${fieldResultsHtml(a)}
    ${a.advancedLocked?lockedCard("Advanced analytics",a.advancedMessage||"Advanced analytics and detailed reports are Business Pro features."):""}
    <div class="row-actions" style="margin-top:16px">${a.advancedLocked?`<button class="btn ghost small" data-upgrade>${icon("lock")} Download CSV report · Pro</button>`:`<button class="btn ghost small" data-campaign-csv="${id}">${icon("download")} Download CSV report</button>`}</div>`);
  }catch(e){modal(`${modalHead("Campaign analytics","Could not load")}<p>${esc(e.message)}</p><button class="btn" data-close>Close</button>`)}
}
function adminUserModal(id,role,status){
  modal(`${modalHead("Admin","Edit user")}
  <form class="form" id="adminUserForm" data-id="${id}">
   <div class="field"><label>Role</label>${customSelect("role",[{value:"USER",label:"User"},{value:"MODERATOR",label:"Moderator"},{value:"ADMIN",label:"Admin"}],role)}</div>
   <div class="field"><label>Status</label>${customSelect("status",[{value:"ACTIVE",label:"Active"},{value:"SUSPENDED",label:"Suspended"}],status)}</div>
   <button class="btn">Save user</button></form>`);
}
function createMenuModal(){
  if(!requireAuth())return;
  const item=(act,ic,title,sub)=>`<button class="create-item" ${act}><span class="statico">${icon(ic)}</span><span class="grow"><strong>${title}</strong><span class="meta block">${sub}</span></span><span class="am-chev">&rsaquo;</span></button>`;
  modal(`${modalHead("Create","What would you like to create?")}
  <div class="create-list">
   ${item('data-go="create"',"edit","Create post","Share information, photos, video or a poll")}
   ${item('data-go="ask"',"help","Ask a question","Get real answers from the hub")}
   ${item('data-create-community',"users","Create hub","Start a city, skill or interest hub")}
   ${item('data-go="earn"',"zap","Find a mission","Accept a paid mission and earn")}
   ${item('data-go="business"',"grid","Business dashboard","Campaigns, submissions, reports and billing")}
   ${item('data-create-campaign',"briefcase","Business campaign","Get real insights from contributors")}
  </div>`);
}
function campaignModal(){ if(!requireAuth())return; closeModal(); go("createcampaign"); }
function viewCreateCampaign(){
  if(!signedIn())return needLogin("For business");
  bizPlan();const advLocked=planKnown()&&!isProPlan();
  const cats=["Price Research","App Testing","Survey","Store Audit","Customer Feedback","Market Research","Product Testing","Other"];
  const types=[["Online","compass"],["Field (On-site)","pin"],["Survey","poll"],["App Testing","zap"]];
  return `<nav class="crumbs"><button data-go="business">Business</button><span aria-hidden="true">&rsaquo;</span><strong>Create Campaign</strong></nav>
  <div class="camp-head"><span class="camp-head-icon">${icon("briefcase")}</span><div><h1>Create Campaign</h1>
  <p>Launch a research or data collection campaign and get real insights from our hub.</p></div></div>
  <ol class="camp-steps">
   <li class="active"><span>1</span><div><strong>Campaign Details</strong><small>Basic information</small></div></li>
   <li><span>2</span><div><strong>Requirements</strong><small>Tasks, evidence &amp; audience</small></div></li>
   <li><span>3</span><div><strong>Budget &amp; Review</strong><small>Payment and publish</small></div></li>
  </ol>
  <form class="camp-layout" id="campaignForm" novalidate>${setTimeout(()=>syncCampaignType(document.getElementById("campaignForm")),0),""}
   <section class="card camp-form-card">
    <h2>Campaign Details</h2><p class="camp-sub">Tell us about your campaign and what you want to achieve.</p>
    <div class="camp-grid">
     <div class="field"><label>Business / Organization Name <em>*</em></label><input name="business" required maxlength="120" placeholder="Your brand"></div>
     <div class="field"><label>Campaign Title <em>*</em></label><input name="title" required placeholder="Competitor price check in your city"></div>
     <div class="field"><label>Campaign Category <em>*</em></label>${customSelect("category",cats.map(c=>({value:c,label:c})),cats[0])}</div>
     <div class="field"><label>Campaign Type <em>*</em></label><div class="type-pills">${types.map((t,i)=>`<label class="type-pill"><input type="radio" name="type" value="${t[0]}" ${i===0?"checked":""}><span>${icon(t[1])}${t[0]}</span></label>`).join("")}</div></div>
     <div class="field"><label>Location / Coverage</label><input name="location" value="Online" placeholder="Online or city, area"></div>
     <div class="field"><label>Target Audience <span class="label-opt">${advLocked?"Business Pro":"optional"}</span></label><input name="audience" placeholder="Students, freelancers, shoppers..." ${advLocked?"disabled":""}>${advLocked?`<small class="field-lock">${icon("lock")} Advanced targeting is Business Pro. <button type="button" class="linkbtn" data-upgrade>Upgrade</button></small>`:""}</div>
     <div class="field"><label>Contributors Needed <em>*</em></label><input name="slots" type="number" min="1" max="1000" step="1" required placeholder="20"></div>
     <div class="field"><label>Reward per Contributor <em>*</em></label><input name="reward" type="number" min="10" max="100000" step="1" required placeholder="300"></div>
     <div class="field"><label>Deadline</label>${customDate("deadline","Select deadline")}</div>
     <div class="field"><label>Minimum GritScore <span class="label-opt">${advLocked?"Business Pro":"optional"}</span></label><input name="minGritScore" type="number" min="0" max="900" step="1" placeholder="0" ${advLocked?"disabled":""}>${advLocked?`<small class="field-lock">${icon("lock")} Advanced targeting is Business Pro.</small>`:""}</div>
    </div>
    <section class="type-fields" id="typeFields" aria-live="polite"></section>
    <div class="field"><label>Campaign cover image <span class="label-opt">optional</span></label>
     ${fileDrop("coverImage","image/*",{icon:"camera",title:"Drop cover image here or browse",hint:"Shown on the mission card and detail page. JPG or PNG."})}</div>
    <div class="field camp-objective"><label>Campaign Objective / Instructions <em>*</em></label>
     <textarea name="desc" rows="4" maxlength="500" required placeholder="Exactly what should contributors check and upload?"></textarea>
     <span class="char-count" id="campCount">0 / 500</span></div>
    <div class="camp-actions"><button type="button" class="btn ghost" data-campaign-cancel>Cancel</button>
     <span class="camp-actions-right"><button type="submit" class="btn soft" data-mode="draft">Save campaign draft</button>
     <button type="submit" class="btn" data-mode="pay">Create and pay</button></span></div>
    <p class="meta camp-note">Budget = contributor rewards + PULSE Campaign Service Fee on top (tiered by reward budget: Free 8% / 6% / 5% / 4%, Business Pro 5% / 4% / 3% / 2.5%). Contributors receive the full reward. A draft stays unpaid and unpublished until you pay from Business.</p>
   </section>
   <aside class="camp-rail">
    <section class="camp-hero"><div><h2>Create a Research Campaign</h2><p>Connecting Businesses. Empowering People. Get verified, real-world data from our trusted hub.</p></div><img src="/pulse/logo-mark.png?v=brand-lime-105" alt="" class="camp-mark"></section>
    <section class="card budget-card"><h3><span class="budget-ico">${icon("chart")}</span>Budget Preview</h3>
     <div class="budget-row"><span>Reward per contributor</span><strong id="bpReward">—</strong></div>
     <div class="budget-row"><span>No. of contributors</span><strong id="bpSlots">—</strong></div>
     <div class="budget-row"><span>Contributor rewards</span><strong id="bpSubtotal">—</strong></div>
     <div class="budget-row"><span id="bpFeeLabel">PULSE Campaign Service Fee (paid by you)</span><strong id="bpFee">—</strong></div>
     <div class="budget-row"><span>Taxes &amp; payment processing (separate)</span><strong>₹0</strong></div>
     <div class="budget-row"><span>Contributor receives per approval</span><strong id="bpNet">—</strong></div>
     <div class="budget-total"><span>Total Estimated Budget (escrow)</span><strong id="bpTotal">—</strong></div>
     <div class="budget-row"><span>Wallet balance used first</span><strong id="bpWallet">—</strong></div>
     <div class="budget-row"><span>Razorpay due (shortfall only)</span><strong id="bpRazorpay">—</strong></div>
     <div class="escrow-info">
      <div class="escrow-head">${icon("shield")}<strong>How escrow &amp; the fee work</strong></div>
      <ul class="escrow-points">
       <li><strong>Wallet first.</strong> Your wallet balance is used first; Razorpay opens only for the shortfall.</li>
       <li><strong>Fee on top, paid by you.</strong> The PULSE Campaign Service Fee is charged on top of rewards — contributors always receive the full reward.</li>
       <li><strong>Escrow holds rewards + fee</strong> until you approve each submission.</li>
      </ul>
      <div class="escrow-fees" role="table" aria-label="Campaign service fee by reward budget">
       <div class="escrow-fee-row escrow-fee-head"><span>Reward budget</span><span>Free</span><span>Pro</span></div>
       <div class="escrow-fee-row"><span>Up to ₹5,000</span><span>8%</span><span>5%</span></div>
       <div class="escrow-fee-row"><span>₹5,001–₹10,000</span><span>6%</span><span>4%</span></div>
       <div class="escrow-fee-row"><span>₹10,001–₹25,000</span><span>5%</span><span>3%</span></div>
       <div class="escrow-fee-row"><span>Above ₹25,000</span><span>4%</span><span>2.5%</span></div>
      </div>
      <p class="escrow-covers">This fee covers campaign publishing, contributor discovery, submission management and campaign tracking.</p>
      <p class="escrow-example"><strong>Example:</strong> ₹100 × 100 contributors = ₹10,000 rewards<br>Free total <strong>₹10,600</strong> (6% fee) · Business Pro total <strong>₹10,400</strong> (4% fee)</p>
     </div>
    </section>
    <section class="card guide-card"><h3><span class="budget-ico">${icon("book")}</span>Campaign Setup Guide</h3>
     <ul>${["Use a clear and specific title","Add detailed instructions and evidence needs","Set a fair reward and realistic deadline","Choose the right target audience","Review the total budget before publishing"].map(x=>`<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
    </section>
   </aside>
  </form>`;
}
const SURVEY_FREE_QUESTIONS=3,SURVEY_MAX_QUESTIONS=50;
function surveyQuestionLimit(){return isProPlan()?SURVEY_MAX_QUESTIONS:SURVEY_FREE_QUESTIONS}
function surveyQuestionCardHtml(n){
 const ex=[["Which brand do you buy most?","Brand A","Brand B","Brand C","Other"],
  ["How often do you buy it?","Daily","Weekly","Monthly","Rarely"],
  ["What matters most?","Price","Quality","Offers","Availability"]][(n-1)%3];
 return `<section class="fq-card" data-sq-card>
  <div class="fq-head"><span class="fq-num">${n}</span><strong>Question ${n}</strong>
  ${n>1?`<button type="button" class="fq-remove" data-sq-remove aria-label="Remove question ${n}">${icon("x")} Remove</button>`:""}</div>
  <div class="field"><label>Poll question <em>*</em></label>
  <input name="surveyQuestion" required maxlength="300" placeholder="${esc(ex[0])}"></div>
  <div class="fq-options">${[1,2,3,4].map(i=>`<div class="field"><label>Option ${i} <em>*</em></label>
   <input name="surveyOption" required maxlength="120" placeholder="${esc(ex[i])}"></div>`).join("")}</div>
 </section>`;
}
function syncSurveyBuilder(form){
 const box=form?.querySelector("#surveyQuestions");if(!box)return;
 const cards=[...box.querySelectorAll("[data-sq-card]")],limit=surveyQuestionLimit(),pro=isProPlan();
 cards.forEach((card,i)=>{card.querySelector(".fq-num").textContent=i+1;
  const st=card.querySelector(".fq-head strong");if(st)st.textContent="Question "+(i+1)});
 const add=form.querySelector("[data-sq-add]");if(add)add.disabled=cards.length>=limit;
 const hint=form.querySelector("#sqHint");
 if(hint)hint.innerHTML=pro?`${cards.length} question${cards.length===1?"":"s"} · Business Pro: up to 50 questions`
  :`${cards.length} / ${SURVEY_FREE_QUESTIONS} questions on Free · <button type="button" class="linkbtn" data-upgrade>Upgrade to Business Pro for up to 50</button>`;
}
function campaignTypeFieldsHtml(type){
 const head=(title,hint)=>`<div class="type-fields-head">${icon(CAMPAIGN_TYPE_META[type].icon)}<div><strong>${title}</strong><span>${hint}</span></div></div>`;
 if(type==="Field (On-site)")return head("Field details","Contributors visit this place and submit photo + price.")+`<div class="camp-grid">
   <div class="field"><label>Shop / place name <em>*</em></label><input name="placeName" required placeholder="Saravana Stores"></div>
   <div class="field"><label>Area / city <em>*</em></label><input name="area" required placeholder="T. Nagar, Chennai"></div></div>
   <div class="field"><label>What must they check? One per line <em>*</em></label>
   <textarea name="checkItems" required rows="3" placeholder="Rice 5kg price&#10;Is the offer available?&#10;Is the product in stock?"></textarea>
   <p class="meta">Contributors check each item at the place and submit photo + price proof.</p></div>`;
 if(type==="Survey")return head("Survey poll","Add poll questions, each with 4 options to choose. Results show as % per question.")+
   `<div class="field"><label>Poll questions <em>*</em></label>
   <p class="meta fq-intro">Add a question, give 4 options below it. Contributors select one option per question and can add an optional note.</p>
   <div id="surveyQuestions" class="fq-list">${surveyQuestionCardHtml(1)}</div>
   <div class="fq-actions"><button type="button" class="fq-add" data-sq-add>${icon("plus")} Add question</button>
   <span class="fq-hint" id="sqHint"></span></div></div>`;
 if(type==="App Testing")return head("App details","Contributors test on their phone and submit device + feedback + screenshot.")+`<div class="camp-grid">
   <div class="field"><label>App name <em>*</em></label><input name="appName" required placeholder="Your app"></div>
   <div class="field"><label>App / store link <em>*</em></label><input name="appLink" type="text" inputmode="url" autocomplete="off" required placeholder="play.google.com/store/apps/..."></div>
   <div class="field"><label>Platform</label>${customSelect("platform",["Android","iOS","Web","Android + iOS"].map(v=>({value:v,label:v})),"Android")}</div></div>
   <div class="field"><label>Test steps, one per line <em>*</em></label><textarea name="testSteps" required rows="3" placeholder="Sign up with mobile number&#10;Place a test order"></textarea></div>`;
 return head("Online details","Contributors open the link and submit result link or screenshot.")+`<div class="camp-grid">
   <div class="field"><label>Website / task link <em>*</em></label><input name="websiteUrl" type="text" inputmode="url" autocomplete="off" required placeholder="example.com/product"></div></div>
   <div class="field"><label>What must they check? One per line <em>*</em></label><textarea name="checkItems" required rows="3" placeholder="Current price&#10;Delivery charge to Chennai"></textarea></div>`;
}
/* Type-field snapshots per campaign type: switching Online -> Survey ->
   Online must bring back exactly what was typed in each type's fields. */
const campaignTypeSnapshots={};
function syncCampaignBudget(form){
 if(!form||form.id!=="campaignForm")return;
 const reward=Number(form.reward?.value||0),slots=Number(form.slots?.value||0);
 const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};
 set("bpReward",reward?rs(reward):"—");set("bpSlots",slots?num(slots):"—");
 const subtotal=reward*slots,feePct=feePctForBudget(subtotal,isProPlan());
 const feeTotal=Math.round(subtotal*feePct)/100,total=Math.round((subtotal+feeTotal)*100)/100;
 const walletBal=Number(walletBalance()??bizPlan()?.walletBalance??0),walletUse=Math.min(walletBal,total);
 set("bpSubtotal",reward&&slots?rs(subtotal):"—");set("bpTotal",reward&&slots?rs(total):"—");
 set("bpWallet",reward&&slots?rs(walletUse)+" of "+rs(walletBal):"—");
 set("bpRazorpay",reward&&slots?rs(total-walletUse):"—");
 set("bpFeeLabel",`PULSE Campaign Service Fee (${feePct}% · ${isProPlan()?"Business Pro":"Free"} owner)`);
 set("bpFee",reward&&slots?rs(feeTotal):"—");
 set("bpNet",reward?rs(reward)+" full reward":"—");
 set("campCount",String(form.desc?.value||"").length+" / 500");
 syncSurveyBuilder(form);
}
function syncCampaignType(form){
 if(!form)return;
 const type=form.querySelector('input[name="type"]:checked')?.value||"Online";
 const box=form.querySelector("#typeFields");
 if(box&&box.dataset.type!==type){
   const prev=box.dataset.type;
   if(prev&&box.children.length)
     campaignTypeSnapshots[prev]={html:box.innerHTML,values:snapshotFields(box)};
   const snap=campaignTypeSnapshots[type];
   box.innerHTML=snap?snap.html:campaignTypeFieldsHtml(type);
   box.dataset.type=type;
   if(type==="Survey"&&!snap){
     /* Rebuild extra survey cards that exist only as saved drafts. */
     const want=Object.keys(readDrafts()).filter(k=>k.includes("|surveyQuestion|")).length;
     const list=box.querySelector("#surveyQuestions");
     while(list&&list.children.length<Math.min(want,surveyQuestionLimit()))
       list.insertAdjacentHTML("beforeend",surveyQuestionCardHtml(list.children.length+1));
   }
   if(snap)restoreSnapshot(box,snap.values);
 }
 restoreDrafts(form);
 syncSurveyBuilder(form);
 const loc=form.querySelector('input[name="location"]');
 if(loc){if(type==="Field (On-site)"&&loc.value==="Online")loc.value="";else if(type==="Online"&&!loc.value)loc.value="Online";
   loc.placeholder=type==="Field (On-site)"?"City / area (auto from place)":"Online or city, area";}
 syncCampaignBudget(form);
}
function msgPersonRow(u,tag){
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
  const handle=u.handle||(u.email?"@"+String(u.email).split("@")[0]:"");
  const meta=[handle,u.city||"",Number(u.followers_count||0)>0?plural(u.followers_count,"follower"):""].filter(Boolean).join(" · ");
  return `<div class="msg-person">${avatar(name,u.avatar_url||u.profile_photo||u.avatar)}
   <div class="grow"><strong><button class="namelink" data-user="${u.id}">${esc(name)}</button></strong>
   <span>${esc(meta||tag||"PULSE member")}</span></div>
   <button class="btn small msg-person-btn" data-message-user="${u.id}">${icon("message")} Message</button></div>`;
}
function newMessageModal(){
  if(!requireAuth())return;
  modal(`${modalHead("Messages","New message")}
  <form class="people-search" id="peopleSearchForm"><div class="field"><label for="peopleQ">Search people</label>
  <input id="peopleQ" name="q" required minlength="2" placeholder="Type a name" autocomplete="off"></div><button class="btn people-search-btn">${icon("search")}<span>Search</span></button></form>
  <div id="peopleResults" class="people-results"></div>
  <section class="follow-sec"><h3>${icon("users")} Your followers</h3><div id="followersList" class="msg-people">${pulseLoader("Loading your followers","pl-small")}</div></section>
  <section class="follow-sec"><h3>${icon("user")} People you follow</h3><div id="followingList" class="msg-people">${pulseLoader("Loading","pl-small")}</div></section>`,"modal-message");
  const fill=(id,path,empty,tag)=>{
    api(path).then(r=>{
      const box=$(id);if(!box)return;
      const users=dedupePeople(asList(r.users||r)).filter(u=>String(u.id)!==String(myId()));
      box.innerHTML=users.length?users.map(u=>msgPersonRow(u,tag)).join(""):`<p class="meta follow-empty">${empty}</p>`;
    }).catch(e=>{const box=$(id);if(box)box.innerHTML=`<p class="meta follow-empty">Could not load: ${esc(e.message)}</p>`});
  };
  fill("#followersList","/pulse/me/followers","No followers yet. When someone follows you, they will appear here and you can message them.","Follows you");
  fill("#followingList","/pulse/me/following","You are not following anyone yet. Search above to find people.","You follow them");
}

/* ---------- Shell: nav, right rail, badges ---------- */
const nav=[["home","Home","home"],["explore","Explore","compass"],["communities","Hubs","users"],
 ["earn","Earn (Missions)","zap"],["wallet","Wallet","wallet"],["gritscore","GritScore","chart"],
 ["messages","Messages","message"],["notifications","Notifications","bell"],["saved","Saved","bookmark"]];
const navMore=[["ask","Ask","help"],["mymissions","My Missions","check"],["leaderboard","Leaderboard","trophy"],
 ["business","Business","briefcase"],["profile","Profile","user"],["settings","Settings","settings"]];
const bottom=[["home","Home","home"],["explore","Explore","compass"],["create","Create","plus"],["earn","Earn","zap"],["business","Business","briefcase"],["profile","Profile","user"]];
const views={home:viewHome,explore:viewExplore,communities:viewCommunities,ask:viewAsk,create:viewCreate,earn:viewEarn,
 wallet:viewWallet,gritscore:viewScore,profile:viewProfile,userprofile:viewUserProfile,saved:viewSaved,
 mymissions:viewMyMissions,leaderboard:viewLeaderboard,business:viewBusiness,createcampaign:viewCreateCampaign,messages:viewMessages,
 notifications:viewNotifications,settings:viewSettings,admin:viewAdmin,search:viewSearch};
function badgeHtml(n){const c=Number(n)||0;return c>0?`<span class="badge nav-badge" aria-label="${c} unread">${c>99?"99+":num(c)}</span>`:""}

/* Flicker/form-erase guard (brand-lime-105): background loads/polls must
   never full-rerender while the user is typing, a modal is open, or a form
   has unsaved text. Drafts autosave to localStorage and restore on reopen;
   explicit renders snapshot + restore field values, focus and scroll. */
const DRAFT_KEY="pulse_drafts_v1";
let pendingBgRender=false;
/* Sensitive fields are NEVER autosaved to localStorage: KYC / ID number,
   UPI, GSTIN, phone, email, OTP, password and team-invite fields. */
const SENSITIVE_FIELD=/(kyc|id_?number|idnumber|aadhaar|aadhar|pan_?number|passport|voter|driving|upi|gstin|gst_?number|phone|mobile|email|otp|one_?time|password|passwd|team_?invite|invite_?email|teammate)/i;
const SEARCH_FIELD_IDS=["globalSearch","exploreSearch","msgSearch","commSearch"];
const draftSkip=el=>{
  if(!el||el.type==="password"||el.type==="file")return true;
  if(SEARCH_FIELD_IDS.includes(el.id))return true;
  if(el.type==="email"||el.type==="tel")return true;
  const form=el.closest?.("form");
  if(form&&["kycForm","teamForm","loginForm","signupForm","otpForm"].includes(form.id))return true;
  if(el.closest?.("#kycCard,.kyc-form,.team-invite-form"))return true;
  const probe=[el.name,el.id,el.getAttribute?.("autocomplete"),el.getAttribute?.("aria-label")].filter(Boolean).join(" ");
  return SENSITIVE_FIELD.test(probe);
};
/* In-memory snapshot across a re-render is not storage, so it may keep
   non-password values the user just typed; passwords/files/search excluded. */
const snapshotSkip=el=>!el||el.type==="password"||el.type==="file"||SEARCH_FIELD_IDS.includes(el.id);
function fieldKey(el){
  const form=el.closest("form");
  const scope=el.closest("#modalRoot")?"modal":"app:"+state.view;
  const fid=form?(form.id||form.className||"form")+(form.dataset?.id?":"+form.dataset.id:""):"noform";
  const name=el.name||el.id||el.type||"field";
  const peers=[...(form||document).querySelectorAll("input,textarea,select")].filter(x=>(x.name||x.id)===(el.name||el.id));
  return scope+"|"+fid+"|"+name+"|"+Math.max(0,peers.indexOf(el));
}
function readDrafts(){
  let d;try{d=JSON.parse(localStorage.getItem(DRAFT_KEY)||"{}")}catch(e){return{}}
  if(!d||typeof d!=="object")return{};
  let changed=false;
  for(const k of Object.keys(d)){
    const parts=k.split("|"),fid=parts[1]||"",name=parts[2]||"";
    if(SENSITIVE_FIELD.test(name)||/(kycForm|teamForm|loginForm|signupForm|otpForm)/.test(fid)){delete d[k];changed=true}
  }
  if(changed)writeDrafts(d);
  return d;
}
function writeDrafts(d){try{localStorage.setItem(DRAFT_KEY,JSON.stringify(d))}catch(e){}}
function saveDraft(el){
  markEdit(el);
  if(draftSkip(el)||!(el.matches?.("input,textarea,select")))return;
  const d=readDrafts(),k=fieldKey(el);
  if(el.type==="checkbox"||el.type==="radio"){if(el.checked)d[k]={c:1,v:el.value};else delete d[k]}
  else if(String(el.value||"").trim())d[k]={v:el.value};
  else delete d[k];
  writeDrafts(d);
}
function clearDraftKeys(keys){
  const d=readDrafts();let changed=false;
  (keys||[]).forEach(k=>{dirtyFields.delete(k);if(k in d){delete d[k];changed=true}});
  if(changed)writeDrafts(d);
}
function clearDraftsFor(form){
  if(!form)return;
  clearDraftKeys([...form.querySelectorAll("input,textarea,select")].map(el=>fieldKey(el)));
}
function restoreDrafts(root){
  if(!root)return;const d=readDrafts();
  root.querySelectorAll("input,textarea,select").forEach(el=>{
    if(draftSkip(el))return;const saved=d[fieldKey(el)];if(!saved)return;
    if(el.type==="checkbox"||el.type==="radio"){if(saved.v===el.value)el.checked=true}
    else if(!String(el.value||"").trim()&&saved.v)el.value=saved.v;
  });
}
function snapshotFields(root){
  const snap={};
  root?.querySelectorAll("input,textarea,select").forEach(el=>{
    if(snapshotSkip(el))return;
    snap[fieldKey(el)]=(el.type==="checkbox"||el.type==="radio")?{c:el.checked,v:el.value}:{v:el.value};
  });
  return snap;
}
function restoreSnapshot(root,snap){
  root?.querySelectorAll("input,textarea,select").forEach(el=>{
    if(snapshotSkip(el))return;const saved=snap[fieldKey(el)];if(!saved)return;
    if(el.type==="checkbox"||el.type==="radio")el.checked=!!saved.c&&saved.v===el.value;
    else if(saved.v!==undefined)el.value=saved.v;
  });
}
/* Approve checklist sync (brand-lime-105): draft/snapshot restore can
   re-tick every approval box on a re-render while the freshly rendered
   Approve button still carries its hard-coded disabled attribute, so the
   boxes looked ticked but Approve stayed locked until an untick/retick.
   Re-sync every approve button from the actual checkbox state. */
function syncApproveButtons(root){
  (root||document).querySelectorAll?.("[data-approve-box]").forEach(box=>{
    const all=[...box.querySelectorAll("[data-approve-check]")];
    const btn=box.querySelector('[data-review$=":1"]');
    if(btn)btn.disabled=!all.length||!all.every(x=>x.checked);
  });
}
/* Background renders are blocked only while the user is actually editing:
   a focused form field, or a dirty field edited in the last few seconds.
   A merely prefilled form (profile, business, filters…) never blocks. */
const dirtyFields=new Set();let lastEditAt=0,flushTimer=null;
function markEdit(el){
  if(!el?.matches?.("input,textarea,select,[contenteditable='true']"))return;
  if(SEARCH_FIELD_IDS.includes(el.id))return;
  try{dirtyFields.add(fieldKey(el))}catch(e){}
  lastEditAt=Date.now();
  clearTimeout(flushTimer);flushTimer=setTimeout(flushPendingRender,4600);
}
function userBusy(){
  if(document.querySelector("#modalRoot .modal-back"))return true;
  const a=document.activeElement;
  if(a?.matches?.("input,textarea,select,[contenteditable='true']")&&!SEARCH_FIELD_IDS.includes(a.id)
     &&a.closest?.("#app form,#modalRoot"))return true;
  return dirtyFields.size>0&&Date.now()-lastEditAt<4500;
}
function flushPendingRender(){if(pendingBgRender&&!userBusy()){pendingBgRender=false;render()}}
document.addEventListener("input",e=>saveDraft(e.target),true);
document.addEventListener("change",e=>saveDraft(e.target),true);
document.addEventListener("focusout",()=>setTimeout(flushPendingRender,600));

/* Live unread badges: poll counts, update sidebar/topbar/mobile. */
let unreadPolling=false;
async function pollUnread(){
  if(!signedIn()||unreadPolling||document.visibilityState!=="visible")return;
  unreadPolling=true;
  try{
    const d=await api("/pulse/unread");
    const next={messages:Number(d.unreadMessages||0),notifications:Number(d.unreadNotifications||0)};
    const changed=next.messages!==state.unread.messages||next.notifications!==state.unread.notifications;
    if(changed){
      const grew=next.messages>state.unread.messages||next.notifications>state.unread.notifications;
      state.unread=next;renderChrome();
      if(grew){
        if(state.view==="messages"){invalidate("messages");if(state.thread)invalidate("thread:"+state.thread);render({background:true})}
        else if(state.view==="notifications"){invalidatePrefix("notifications:");render({background:true})}
      }
    }
  }catch(e){/* next poll retries */}
  unreadPolling=false;
}
function startUnreadPoll(){
  setInterval(pollUnread,15000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")pollUnread()});
  window.addEventListener("focus",pollUnread);
}
function renderRight(){
  const rail=$("#rightRail");if(!rail)return;
  const comms=state.homeSuggested?.length?state.homeSuggested:(asList(state.explore?.communities).length?asList(state.explore.communities):state.communities);
  const miss=availableMissions(state.homePicks?.length?state.homePicks:(asList(state.explore?.missions).length?asList(state.explore.missions):state.missions));
  const leaders=dedupePeople(state.leaderboard.length?state.leaderboard:asList(state.explore?.people));if(!state.leaderboard.length&&!state.loading["leaderboard:overall"])load("leaderboard:overall","/pulse/leaderboard?period=overall&scope=overall");
  const me=state.me,u=identityUser()||{};
  const name=identityName();
  const score=gritScoreValue(me);
  const stats=gritScoreStats(me);
  const earnings=totalEarnedValue();
  const profileCard=signedIn()&&!identityUser()?`<section class="profile-card" aria-busy="true"><div class="pc-head"><span class="avatar lg identity-skel" aria-hidden="true"></span><div class="grow"><strong>Loading your profile</strong><span>One moment…</span></div></div></section>`
  :signedIn()&&identityUser()?`<section class="profile-card">
   <div class="pc-head">${avatar(name||"Member",u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar,"lg")}
    <div class="grow"><strong>${esc(name||"Member")}${u.is_verified||u.verified?` <span class="verified">${icon("check")}</span>`:""}</strong>
    <span>${u.email?"@"+esc(String(u.email).split("@")[0]):esc(u.city||"PULSE contributor")}</span></div></div>
   <button class="pc-score" data-go="gritscore"><span class="shield-badge">${icon("shield")}</span>
    <span class="grow"><small>GritScore</small><strong>${gritScoreDisplay(score)}${score!==null&&score!==undefined&&Number(score)>=300?` <em>/ 900</em>`:""}</strong></span><span class="am-chev">&rsaquo;</span></button>
   <div class="pc-stats"><div><span>Missions</span><strong>${num(stats.approved)}</strong></div>
    <div><span>Approved</span><strong>${num(stats.approved)}</strong></div>
    <div><span>Earnings</span><strong>${earnings===null||earnings===undefined?"—":rs(earnings)}</strong></div></div>
   <button class="btn pc-btn" data-go="profile">View Profile</button></section>`
  :`<section class="profile-card"><div class="pc-head">${avatar("PULSE",null,"lg")}<div class="grow"><strong>Grit&amp;Gigs PULSE</strong><span>Connecting Businesses. Empowering People.</span></div></div>
   <p class="pc-note">Log in to see your real GritScore, missions and earnings here.</p>
   <button class="btn pc-btn" data-auth="login">Log in</button>
   <button class="btn soft pc-btn" data-auth="signup">Create free account</button>${googleBtn("pc-btn")}</section>`;
  const railEmpty=(ic,text,btn)=>`<div class="rail-empty"><span class="rail-empty-ico">${icon(ic)}</span><p>${text}</p>${btn}</div>`;
  rail.innerHTML=`${profileCard}
  <section class="mini-card opp-card"><div class="sec-head rail-head"><h3><span class="rail-ico">${icon("zap")}</span>Today's Missions</h3><button class="linkbtn" data-go="earn">See All</button></div>
   ${miss.length?miss.slice(0,3).map(raw=>{const m=raw.desc!==undefined?raw:normMission(raw);return `<button class="opp" data-mission="${m.id}"><span class="opp-icon">${icon("briefcase")}</span>
     <span class="grow"><strong>${esc(m.title)}</strong><span>${esc(m.place)} &middot; ${rs(m.reward)}</span></span><span class="am-chev">&rsaquo;</span></button>`}).join("")
     :railEmpty("briefcase","No live missions right now.",`<button class="btn soft small rail-cta" data-create-campaign>Create a campaign</button>`)}</section>
  <section class="mini-card"><div class="sec-head rail-head"><h3><span class="rail-ico">${icon("users")}</span>Suggested hubs</h3></div>
   ${comms.length?comms.slice(0,4).map(c=>`<div class="suggest">${avatar(c.title,c.avatar_url,"sm")}
     <div class="grow"><strong>${esc(c.name)}</strong><span>${membersLabel(c)}</span></div>
     ${signedIn()?hubJoinBtn(c,"linkbtn"):`<button class="linkbtn" data-community="${esc(c.slug)}">Open</button>`}</div>`).join("")
     :railEmpty("users","No hubs yet.",`<button class="btn soft small rail-cta" data-go="communities">Create the first</button>`)}</section>
  <section class="mini-card"><div class="sec-head rail-head"><h3><span class="rail-ico">${icon("trophy")}</span>Leaderboard</h3></div>
   ${leaders.length?leaders.slice(0,3).map((x,i)=>{const n=x.name||((x.first_name||"")+" "+(x.last_name||"")).trim()||"Member";
     const r=Number(x.rank||i+1);return `<div class="suggest rail-rank"><span class="rail-rank-num rail-rank-${r<=3?r:"plain"}" aria-label="Rank ${r}">${r<=3?icon("trophy"):""}<strong>${r}</strong></span><button class="rail-rank-avatar" data-user="${x.id}" aria-label="View ${esc(n)} profile">${avatar(n,x.avatar_url||x.avatar||x.profile_photo,"sm")}</button><div class="grow"><strong><button class="namelink" data-user="${x.id}">${esc(n)}</button></strong><span>Rank ${r}</span></div><strong class="rail-rank-score${Number((x.gritScore??x.grit_score)||0)>=300?" scored":" building"}">${scoreLabel(x.gritScore??x.grit_score)}</strong></div>`}).join("")
     :railEmpty("trophy","No ranked contributors yet. Complete a mission to appear here.","")}
   <button class="btn soft small rail-cta" data-go="leaderboard">See full leaderboard</button></section>`;
}
function renderChrome(){
  $$("[data-icon]").forEach(e=>e.innerHTML=icon(e.dataset.icon));
  $$("[data-iconbtn]").forEach(e=>{const b=e.dataset.badge;e.innerHTML=icon(e.dataset.iconbtn)+(b?badgeHtml(state.unread[b]):"")});
  const isAdmin=state.me?.user?.role==="ADMIN";
  const more=isAdmin?[...navMore,["admin","Admin","shield"]]:navMore;
  const bizSub=(state.view==="business"||state.view==="createcampaign")?`<div class="biz-sub">
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="dashboard"?"active":""}" data-biz-go="dashboard">${icon("grid")} Dashboard</button>
    <button class="biz-subitem ${state.view==="createcampaign"?"active":""}" data-create-campaign>${icon("plus")} Create Campaign</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="campaigns"?"active":""}" data-biz-go="campaigns">${icon("briefcase")} My Campaigns</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="submissions"?"active":""}" data-biz-go="submissions">${icon("check")} Submissions</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="reports"?"active":""}" data-biz-go="reports">${icon("chart")} Reports</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="profile"?"active":""}" data-biz-go="profile">${icon("user")} Business profile</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="team"?"active":""}" data-biz-go="team">${icon("users")} Team</button>
    <button class="biz-subitem ${state.view==="business"&&state.bizTab==="billing"?"active":""}" data-biz-go="billing">${icon("wallet")} Billing</button></div>`:"";
  const navBtn=n=>`<button class="navitem ${(state.community?n[0]==="communities":state.view===n[0])||(n[0]==="business"&&state.view==="createcampaign")?"active":""}" data-go="${n[0]}">${icon(n[2])}${n[1]}${
    n[0]==="messages"?badgeHtml(state.unread.messages):n[0]==="notifications"?badgeHtml(state.unread.notifications):""}</button>`;
  $("#sideNav").innerHTML=`<div class="nav-more-label">Main</div>`+nav.slice(0,3).map(navBtn).join("")+`<div class="nav-more-label">Earn &amp; proof</div>`+nav.slice(3,6).map(navBtn).join("")+`<div class="nav-more-label">Connect</div>`+nav.slice(6).map(navBtn).join("")+`<div class="nav-more-label">More</div>`+more.map(n=>navBtn(n)+(n[0]==="business"?bizSub:"")).join("");
  const sp=$("#sideProfile");if(sp){const u2=identityUser()||{};const nm=identityName();
   sp.innerHTML=signedIn()&&identityUser()?`<button class="side-profile" data-go="profile">${avatar(nm||"Member",u2.avatar_url||u2.profile_photo||u2.profilePhoto||u2.avatar,"sm")}<span class="grow"><strong>${esc(nm||"Member")}</strong><span>${gritScoreValue(state.me)!==null&&Number(gritScoreValue(state.me))>=300?"GritScore "+num(gritScoreValue(state.me)):authPending||state.me?._cached?"Loading your score":"Building your score"}</span></span><span aria-hidden="true">&rsaquo;</span></button>`
   :signedIn()?`<div class="side-profile identity-loading" aria-busy="true"><span class="avatar sm identity-skel" aria-hidden="true"></span><span class="grow"><strong>Loading…</strong><span>Your profile</span></span></div>`
   :`<div class="side-login"><strong>Join PULSE free</strong><span>Earn from real missions.</span>${googleBtn("side-google")}<button class="btn small side-login-btn" data-auth="login">Log in</button></div>`}
  $("#bottomNav").innerHTML=bottom.map(n=>n[0]==="create"
    ?`<button data-create-menu aria-label="Create">${icon(n[2])}${n[1]}</button>`
    :`<button class="${state.view===n[0]||(n[0]==="business"&&state.view==="createcampaign")?"active":""}" data-go="${n[0]}" aria-label="${n[1]}"><span class="bottom-ico">${icon(n[2])}${n[0]==="profile"?badgeHtml(state.unread.messages+state.unread.notifications):""}</span>${n[1]}</button>`).join("");
  const scoreEl=$("#railScore"),walletEl=$("#railWallet"),meterEl=$("#railMeter"),ctaEl=$("#railAuth");
  if(state.me){
    if(scoreEl)scoreEl.textContent=gritScoreDisplay(gritScoreValue(state.me));
    if(walletEl)walletEl.textContent=rs(walletBalance()??state.me.wallet?.balance);
    if(meterEl)meterEl.style.width=Math.min(100,Math.max(0,(Number(gritScoreValue(state.me)||0)/900)*100))+"%";
    if(ctaEl)ctaEl.innerHTML="";
  }else{
    if(scoreEl)scoreEl.textContent="—";if(walletEl)walletEl.textContent="—";if(meterEl)meterEl.style.width="0%";
    if(ctaEl)ctaEl.innerHTML=signedIn()?"":`<button class="btn small" data-auth="login">Log in</button>`;
  }
  const topAvatar=$("#topAvatar");
  if(topAvatar){
    const u=identityUser(),nm=identityName();
    const av=u?.avatar_url||u?.profile_photo||u?.profilePhoto||u?.avatar;
    if(av)topAvatar.innerHTML=`<img src="${esc(av)}" alt="">`;
    else if(nm)topAvatar.textContent=nm.trim()[0].toUpperCase();
    else topAvatar.innerHTML=`<span class="identity-skel" aria-hidden="true"></span>`;
    topAvatar.style.visibility=signedIn()&&!u?"hidden":"";
  }
  const loginBtn=$("#topLogin");const authed=signedIn()||!!state.me;
  if(loginBtn){loginBtn.hidden=authed;loginBtn.style.display=authed?"none":""}
  const tg=$("#topGoogle");if(tg){tg.hidden=authed;tg.style.display=authed?"none":""}
  if(topAvatar)topAvatar.hidden=!authed;
  const tc=$("#topChev");if(tc)tc.hidden=!authed;
}
function renderErrorHtml(err){return `<div class="card empty" role="alert">${icon("shield")}<h3>PULSE could not load this screen</h3><p>${esc(err?.message||"Something went wrong. Please try again.")}</p><button class="btn" data-render-retry>Try again</button></div>`}
function render(opts={}){
  try{renderInner(opts)}catch(err){console.error(err);authPending=false;document.body.classList.remove("auth-pending");const app=$("#app");if(app)app.innerHTML=renderErrorHtml(err);try{renderRight()}catch(e){}}
}
function renderInner(opts={}){
  /* Reload flash guard: keep the boot loader until bootstrap resolves;
     never paint empty hubs/leaderboard/identity states first. */
  if(!state.booted){renderChrome();return}
  if(opts.background&&userBusy()){pendingBgRender=true;renderChrome();return}
  pendingBgRender=false;
  const app=$("#app"),snap=snapshotFields(app),scrollY=window.scrollY;
  const active=document.activeElement;
  const activeKey=active&&app?.contains(active)&&active.matches?.("input,textarea,select")?fieldKey(active):null;
  const selStart=activeKey?active.selectionStart:null,selEnd=activeKey?active.selectionEnd:null;
  renderChrome();
  document.querySelector(".shell")?.classList.toggle("shell-messages",state.view==="messages");
  document.querySelector(".shell")?.classList.toggle("shell-wide",state.view==="createcampaign");
  app.innerHTML=(views[state.view]||viewHome)();
  restoreDrafts(app);restoreSnapshot(app,snap);syncApproveButtons(app);
  const campForm=document.getElementById("campaignForm");
  if(campForm)syncCampaignType(campForm);
  initHeroCarousel();
  renderRight();
  const th=$("#msgThread");if(th)th.scrollTop=th.scrollHeight;
  if(activeKey){
    const el=[...app.querySelectorAll("input,textarea,select")].find(x=>fieldKey(x)===activeKey);
    if(el){el.focus({preventScroll:true});try{el.setSelectionRange(selStart,selEnd)}catch(e){}}
  }
  if(!opts.top&&scrollY)window.scrollTo({top:scrollY});
}
const ROUTE_VIEWS=["home","explore","communities","ask","create","earn","wallet","gritscore","profile","saved","mymissions","leaderboard","business","createcampaign","messages","notifications","settings","admin","search"];
let applyingHash=false,lastHash=location.hash||"";
function setHash(h,push=false){
  const target="#"+h;
  try{
    if(push&&location.hash!==target)history.pushState(null,"",location.pathname+location.search+target);
    else history.replaceState(null,"",location.pathname+location.search+target);
  }catch(e){}
  lastHash=target;
}
function go(v,hash){
  closeModal();closeCSelects();closeDatePicks();
  state.view=v;
  if(v==="business"&&!(hash||"").startsWith("business-")){state.bizTab="dashboard";hash="business-dashboard"}
  const wasHub=!!state.community;
  if(v!=="home")state.community=null;
  if(v==="home"&&wasHub&&!hash?.startsWith("hub-")){state.community=null;setTimeout(()=>loadFeed(true),0)}
  if(v!=="messages")state.thread=null;
  dirtyFields.clear();
  if(!applyingHash)setHash(hash||v,true);
  render();window.scrollTo({top:0,behavior:"smooth"});
  if(v==="earn"&&!state.missionsLoaded)loadMissions();
  if(v==="explore")loadExplore(state.tabs.explore);
}
function openHub(slug){if(["following","unanswered"].includes(state.sort))state.sort="hot";let s=String(slug||"");try{s=decodeURIComponent(s)}catch(e){}state.community=s.replace(/^[rh]\//i,"").replace(/\/+$/,"").trim().toLowerCase();state.hubLoadError=null;state.feed.nextCursor=null;state.feed.offset=0;go("home","hub-"+state.community);loadFeed(true);ensureHubLoaded(state.community)}
let hubLoadSlug=null;
async function ensureHubLoaded(slug){
  if(!slug||hubLoadSlug===slug)return;
  if(state.communities.some(c=>String(c.slug).toLowerCase()===String(slug).toLowerCase()))return;
  hubLoadSlug=slug;
  try{const rows=asList(await api("/pulse/communities?tab=discover&limit=100"));
    const found=rows.find(c=>String(c.slug).toLowerCase()===String(slug).toLowerCase());
    if(found&&!state.communities.some(c=>String(c.slug).toLowerCase()===String(slug).toLowerCase()))state.communities=[...state.communities,normCommunity(found)];
    if(!found&&state.community===slug)state.hubLoadError="not-found";
  }catch(e){if(state.community===slug&&state.communities.length)state.hubLoadError=e.message}
  finally{if(hubLoadSlug===slug)hubLoadSlug=null;if(state.community===slug)render({background:true})}
}
function openUser(id){state.profileUser=id;go("userprofile","user-"+id)}
function tryPendingPost(final=false){
  if(!state.pendingPost)return false;
  const el=document.querySelector(`[data-post="${CSS.escape(String(state.pendingPost))}"]`);
  if(el){state.pendingPost=null;el.scrollIntoView({behavior:"smooth",block:"center"});
    el.classList.add("post-highlight");setTimeout(()=>el.classList.remove("post-highlight"),2200);return true}
  if(final){state.pendingPost=null;toast("That post is not in the current feed. Search for it above.")}
  return false;
}
function scrollToPost(id){
  state.pendingPost=id;go("home","post-"+id);
  setTimeout(()=>tryPendingPost(state.feed.loaded),150);
}
function applyHash(){
  const h=(location.hash||"").replace(/^#\/?/,"");
  lastHash=location.hash||"";
  if(!h)return false;
  applyingHash=true;
  try{
    let m;
    if((m=h.match(/^post[/-]([0-9a-f-]{36})$/i))){scrollToPost(m[1]);return true}
    if((m=h.match(/^(?:user|gritscore)[/-]([0-9a-f-]{36})$/i))){openUser(m[1]);return true}
    if((m=h.match(/^(?:hub|h)[/-]([a-z0-9_-]+)\/?$/i))){openHub(m[1]);return true}
    if((m=h.match(/^business[/-](dashboard|campaigns|submissions|reports|profile|team|billing)$/))){state.bizTab=m[1];go("business","business-"+m[1]);setHash("business-"+m[1]);return true}
    if(h==="business"){state.bizTab="dashboard";go("business","business-dashboard");setHash("business-dashboard");return true}
    if(ROUTE_VIEWS.includes(h)){go(h,h);return true}
    /* Unknown hash: land on home instead of a blank/stale screen. */
    state.community=null;go("home","home");setHash("home");return true;
  }finally{applyingHash=false}
}
function onHashNav(){
  if(applyingHash||location.hash===lastHash)return;
  if(!location.hash){lastHash="";applyingHash=true;try{go("home","home")}finally{applyingHash=false}return}
  applyHash();
}
window.addEventListener("hashchange",onHashNav);
window.addEventListener("popstate",onHashNav);

/* Google login: old index.html/main.js popup flow, lands back on PULSE index. */
let ggPoll=null;
function googleSignIn(){
  const mobile=/Android|iPhone|iPod|iPad|Mobile|Opera Mini|IEMobile|BlackBerry/i.test(navigator.userAgent)||(navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height)<768);
  if(mobile){location.href="/api/auth/google/login";return}
  const w=window.open("/api/auth/google/login","gritgigs_google","width=520,height=680");
  if(!w){location.href="/api/auth/google/login";return}
  try{w.focus()}catch(e){}
  const seen=localStorage.getItem("se_token");const deadline=Date.now()+120000;
  clearInterval(ggPoll);
  ggPoll=setInterval(()=>{if(Date.now()>deadline){clearInterval(ggPoll);return}
    const tok=localStorage.getItem("se_token");
    if(tok&&tok!==seen){clearInterval(ggPoll);closeModal();toast("Welcome to PULSE");bootstrap()}},400);
}
window.addEventListener("message",e=>{
  if(e.origin!==location.origin)return;const d=e.data;
  if(!d||typeof d.success!=="boolean")return;
  clearInterval(ggPoll);
  if(d.success&&d.data?.accessToken){
    localStorage.setItem("se_token",d.data.accessToken);
    if(d.data.refreshToken)localStorage.setItem("se_refresh",d.data.refreshToken);
    if(d.data.user)localStorage.setItem("se_user",JSON.stringify(d.data.user));
    closeModal();toast("Welcome to PULSE");bootstrap();
  }else toast(d.message||"Google sign-in failed. Please try again.");
});
/* Referral: ?ref=CODE is stored as the gg_ref cookie (30 days) that the
   server reads at signup to attach the referrer. */
function captureReferral(){
  try{
    const code=new URLSearchParams(location.search).get("ref");
    if(!code||!/^[A-Za-z0-9_-]{1,64}$/.test(code.trim()))return;
    document.cookie="gg_ref="+encodeURIComponent(code.trim())
      +"; Max-Age="+(30*24*3600)+"; Path=/; SameSite=Lax"
      +(location.protocol==="https:"?"; Secure":"");
  }catch(e){}
}
/* ---------- Bootstrap: real public data, signed in or out ---------- */
function applyBootstrap(d){
  if(!d)return;
  if(Array.isArray(d.communities))state.communities=d.communities.map(c=>({
    id:c.id,slug:c.slug||String(c.name||"").replace(/^[rh]\//,""),name:String(c.name||("h/"+c.slug)).replace(/^r\//,"h/"),title:c.title||c.name||c.slug,
    members:c.members??c.member_count??0,posts:c.posts??c.post_count??0,description:c.description||"",category:c.category||"",city:c.city||"",
    avatar_url:c.avatar_url||null,banner_url:c.banner_url||null,creator_id:c.creator_id||c.owner_id||null,joined:!!c.joined,requested:!!c.requested}));
  if(Array.isArray(d.posts)&&!state.community){state.posts=d.posts;state.feed.loaded=true;state.feed.offset=d.posts.length;
    state.feed.hasMore=d.postsHasMore??d.hasMore??d.has_more??false;state.feed.nextCursor=d.postsNextCursor??d.nextCursor??d.next_cursor??null}
  if(Array.isArray(d.missions))state.missions=d.missions.map(normMission);
  if(Array.isArray(d.leaderboard))state.leaderboard=d.leaderboard;
  if(d.explore)state.explore=d.explore;
  if(d.stats)state.homeStats={...(state.homeStats||{}),...Object.fromEntries(Object.entries(d.stats).filter(([,v])=>v!==null&&v!==undefined))};
  if(d.me){const prev=state.me||{},pu=prev.user||{};
    const gs=(d.me.gritScore&&typeof d.me.gritScore==="object")?d.me.gritScore:{score:d.me.gritScore??gritScoreValue(prev),stats:gritScoreStats(prev)};
    state.me={...prev,...d.me,gritScore:gs,
      user:{...pu,id:d.me.id||pu.id,name:d.me.name||pu.name||"",first_name:pu.first_name||String(d.me.name||"").split(" ")[0]||"",last_name:pu.last_name||String(d.me.name||"").split(" ").slice(1).join(" "),email:d.me.email||pu.email||"",city:d.me.city||pu.city||"",role:d.me.role||pu.role||"",avatar_url:d.me.avatar||d.me.avatar_url||pu.avatar_url||pu.profile_photo||null}};
    delete state.me._cached;
    state.joined=Array.isArray(d.me.joined)?d.me.joined:(d.me.user?.joined||state.joined);
    if(Array.isArray(d.me.requestedHubs))state.hubRequested=d.me.requestedHubs;
    state.following=Array.isArray(d.me.followingIds)?d.me.followingIds:state.following;
    state.requested=Array.isArray(d.me.requestedIds)?d.me.requestedIds:state.requested;
    state.followerIds=Array.isArray(d.me.followerIds)?d.me.followerIds:state.followerIds;
    if(Array.isArray(d.me.savedPostIds))state.savedPostIds=d.me.savedPostIds.map(String);
    if(Array.isArray(d.me.savedMissionIds))state.savedMissionIds=d.me.savedMissionIds;
    if(Array.isArray(d.me.savedCommunitySlugs))state.savedCommunitySlugs=d.me.savedCommunitySlugs}
  if(!d.me)state.savedPostIds=[];
  const unread=d.unread||d.unreadCounts||d.counts||{};
  state.unread={notifications:Number(unread.notifications??d.me?.unreadNotifications??d.unread_notifications??0),
                messages:Number(unread.messages??d.me?.unreadMessages??d.unread_messages??0)};
}
async function loadHome(){
  try{const d=await api("/pulse/home");if(!d)return;
    if(d.stats)state.homeStats={...(state.homeStats||{}),...Object.fromEntries(Object.entries(d.stats).filter(([,v])=>v!==null&&v!==undefined))};
    if(Array.isArray(d.missionPicks))state.homePicks=d.missionPicks.map(normMission);
    if(Array.isArray(d.suggestedCommunities))state.homeSuggested=d.suggestedCommunities.map(normCommunity);
    if(Array.isArray(d.feed)&&!state.posts.length){state.posts=d.feed;state.feed.loaded=true}
    render({background:true});
  }catch(e){/* bootstrap stats remain the honest fallback */}
}
async function bootstrap(){
  try{applyBootstrap(await api("/pulse/bootstrap"))}
  catch(e){state.feed.error="PULSE could not load: "+e.message;state.feed.loaded=true}
  state.booted=true;authPending=false;document.body.classList.remove("auth-pending");
  render();tryPendingPost(false);
  loadHome();
  loadExplore(state.tabs.explore);
  if(signedIn()){load("me","/pulse/me?lite=1");load("wallet","/pulse/wallet")}
  if(!state.leaderboard.length)load("leaderboard:overall","/pulse/leaderboard?period=overall&scope=overall");
  /* Fresh paginated feed replaces bootstrap slice when the endpoint answers. */
  loadFeed(true);
}

/* ---------- Actions: API first, UI updates only on success ---------- */
async function refreshMe(){invalidate("me");load("me","/pulse/me?lite=1",true)}
document.addEventListener("click",async e=>{
  const csBtn=e.target.closest("[data-cselect-btn]");
  if(csBtn){const w=csBtn.closest("[data-cselect]");const menu=portalPop(w,popEl(w,".cselect-menu"));const open=menu.hidden;closeCSelects(w);closeDatePicks();menu.hidden=!open;w.classList.toggle("open",open);csBtn.setAttribute("aria-expanded",String(open));if(open){positionCSelect(w);requestAnimationFrame(()=>positionCSelect(w));menu.querySelector(".cselect-opt.selected,.cselect-opt")?.focus()}return}
  const csOpt=e.target.closest("[data-cselect-opt]");
  if(csOpt){const w=popOwner(csOpt);if(!w)return;w.querySelector("input[type=hidden]").value=csOpt.dataset.cselectOpt;
    w.querySelector(".cselect-label").textContent=csOpt.dataset.cselectText||csOpt.textContent.trim();
    w.querySelector("[data-cselect-btn]").setAttribute("aria-label",w.querySelector("input[type=hidden]").name+": "+(csOpt.dataset.cselectText||""));
    popEl(w,".cselect-menu").querySelectorAll(".cselect-opt").forEach(o=>{o.classList.toggle("selected",o===csOpt);o.setAttribute("aria-selected",String(o===csOpt))});
    closeCSelects();w.querySelector("[data-cselect-btn]").focus();return}
  if(!e.target.closest("[data-cselect],.cselect-menu"))closeCSelects();
  if(!e.target.closest("[data-dpick],.dpick-pop"))closeDatePicks();
  if(!e.target.closest(".msg-menu,[data-msg-actions]"))closeMsgMenu();
  if(e.target.matches("[data-close-back]")){closeModal();return}
  const menuBtn=e.target.closest("[data-menu]");
  if(!menuBtn)$$(".menu").forEach(m=>m.hidden=true);
  const t=e.target.closest("[data-go],[data-auth],[data-close],[data-join],[data-leave-community],[data-like],[data-save],[data-save-mission],[data-save-community],[data-wallet-more],[data-vote],[data-poll-vote],[data-sort],[data-community],[data-user],[data-follow],[data-mission],[data-accept],[data-share],[data-share-score],[data-toggle-comments],[data-reload-comments],[data-open-post],[data-load-more],[data-menu],[data-edit-post],[data-delete-post],[data-report],[data-create-community],[data-edit-community],[data-delete-community],[data-message-user],[data-thread],[data-close-thread],[data-notif],[data-notif-read],[data-submit-mission],[data-dispute],[data-evidence],[data-evidence-link],[data-evidence-nav],[data-biz-tab],[data-admin-tab],[data-pay-campaign],[data-pay-wallet],[data-review],[data-edit-campaign],[data-close-campaign],[data-campaign-analytics],[data-campaign-csv],[data-remove-team],[data-subscription],[data-admin-user],[data-admin-withdraw],[data-admin-hub-delete],[data-admin-post-remove],[data-copy-upi],[data-copy-gg],[data-verify-business],[data-save-fee-tiers],[data-admin-close-mission],[data-resolve-report],[data-resolve-dispute],[data-clear-mission-filter],[data-mission-cat],[data-retry],[data-logout],[data-forgot],[data-tab],[data-create-menu],[data-create-campaign],[data-new-message],[data-google],[data-explore-cat],[data-ask-cat],[data-settings-go],[data-wallet-withdraw],[data-wallet-add],[data-topup-preset],[data-date-btn],[data-date-nav],[data-date-day],[data-date-today],[data-date-clear],[data-campaign-cancel],[data-biz-go],[data-poll-add],[data-poll-remove],[data-sq-add],[data-sq-remove],[data-follow-respond],[data-hub-respond],[data-upgrade],[data-followback-dismiss],[data-msg-actions],[data-msg-react],[data-msg-reply],[data-msg-reply-cancel],[data-msg-copy],[data-msg-forward],[data-forward-to],[data-msg-save],[data-msg-media],[data-msg-attach-remove],[data-profile-list],[data-share-profile],[data-share-to],[data-share-send],[data-share-copy],[data-resend-invite],[data-cancel-invite],[data-team-invite-respond],[data-invite-open-business],[data-retry-missions],[data-search-retry],[data-render-retry]");
  if(!t)return;
  const d=t.dataset;
  try{
    if(t.hasAttribute("data-sq-add")){const form=t.closest("#campaignForm"),box=form?.querySelector("#surveyQuestions");
      if(box&&box.children.length<surveyQuestionLimit()){box.insertAdjacentHTML("beforeend",surveyQuestionCardHtml(box.children.length+1));
        syncSurveyBuilder(form);box.lastElementChild.querySelector('input[name="surveyQuestion"]')?.focus()}return}
    if(t.hasAttribute("data-sq-remove")){const form=t.closest("#campaignForm"),card=t.closest("[data-sq-card]");
      if(card&&form.querySelectorAll("[data-sq-card]").length>1){card.remove();syncSurveyBuilder(form)}return}
    if(t.hasAttribute("data-poll-add")){const rows=document.getElementById("pollRows");if(rows&&rows.children.length<6){const n=rows.children.length+1;const div=document.createElement("div");div.className="poll-row";div.innerHTML=`<span class="poll-num">${n}</span><input name="pollOption" maxlength="60" placeholder="Option ${n}" autocomplete="off"><span class="poll-count">0/60</span><button type="button" class="poll-remove" data-poll-remove aria-label="Remove option">${icon("x")}</button>`;rows.appendChild(div);div.querySelector("input").focus();syncPollBuilder()}}
    else if(t.hasAttribute("data-poll-remove")){t.closest(".poll-row")?.remove();syncPollBuilder()}
    else if(t.hasAttribute("data-render-retry")){state.cacheErr={};bootstrap()}
    else if(t.hasAttribute("data-search-retry"))runSearch(state.search?.q||"","foryou");
    else if(d.exploreCat){state.commQuery=d.exploreCat;state.tabs.communities="discover";go("communities")}
    else if(d.askCat){const inp=document.querySelector('#askForm input[name="title"]');if(inp){inp.value=d.askCat+": "+inp.value.replace(/^[A-Za-z ]+: /,"");inp.focus()}else toast("Log in to ask about "+d.askCat)}
    else if(d.settingsGo){document.getElementById(d.settingsGo)?.scrollIntoView({behavior:"smooth",block:"start"})}
    else if(t.hasAttribute("data-wallet-withdraw")){document.getElementById("withdrawCard")?.scrollIntoView({behavior:"smooth",block:"center"});document.querySelector('#withdrawForm input[name="amount"]')?.focus()}
    else if(t.hasAttribute("data-date-btn")){const w=t.closest("[data-dpick]"),pop=portalPop(w,popEl(w,".dpick-pop"));
      const open=pop.hidden;closeDatePicks(w);closeCSelects();
      if(open){renderCalendar(w);pop.hidden=false;w.classList.add("open");t.setAttribute("aria-expanded","true");positionDatePick(w);requestAnimationFrame(()=>positionDatePick(w));
        (pop.querySelector(".dpick-day.selected")||pop.querySelector(".dpick-day.today:not(:disabled)")||pop.querySelector(".dpick-day:not(:disabled)"))?.focus()}}
    else if(d.dateNav){const w=popOwner(t);let y=Number(w.dataset.viewY),m=Number(w.dataset.viewM)+Number(d.dateNav);
      if(m<0){m=11;y--}if(m>11){m=0;y++}w.dataset.viewY=y;w.dataset.viewM=m;renderCalendar(w);positionDatePick(w);
      popEl(w,".dpick-pop").querySelector(`[data-date-nav="${d.dateNav}"]`)?.focus()}
    else if(d.dateDay)setDateValue(popOwner(t),d.dateDay);
    else if(t.hasAttribute("data-date-today"))setDateValue(popOwner(t),dateKey(new Date()));
    else if(t.hasAttribute("data-date-clear"))setDateValue(popOwner(t),"");
    else if(t.hasAttribute("data-wallet-add"))addMoneyModal();
    else if(d.topupPreset){const inp=document.querySelector('#topupForm input[name="amount"]');if(inp)inp.value=d.topupPreset;
      $$(".topup-preset").forEach(b=>b.classList.toggle("active",b===t));topupError("")}
    else if(t.hasAttribute("data-google"))googleSignIn();
    else if(t.hasAttribute("data-create-menu"))createMenuModal();
    else if(t.hasAttribute("data-campaign-cancel"))go("business");
    else if(t.hasAttribute("data-upgrade")){closeModal();state.bizTab="billing";go("business","business-billing")}
    else if(d.bizGo){state.bizTab=d.bizGo;go("business","business-"+d.bizGo)}
    else if(t.hasAttribute("data-create-campaign"))campaignModal();
    else if(t.hasAttribute("data-new-message"))newMessageModal();
    else if(d.tab){const[g,k]=d.tab.split(":");state.tabs[g]=k;render();
      if(g==="earn")loadMissions();
      if(g==="explore")loadExplore(k);
      if(g==="search"&&state.search?.q)runSearch(state.search.q,k);
    }
    else if(d.go)go(d.go);
    else if(d.auth)authModal(d.auth,d.authEmail||"");
    else if(t.hasAttribute("data-close"))closeModal();
    else if(d.menu){const m=$("#menu-"+CSS.escape(d.menu));if(m)m.hidden=!m.hidden}
    else if(d.sort){if(d.sort==="following"&&!requireAuth())return;state.sort=d.sort;state.feed.nextCursor=null;state.feed.offset=0;render();loadFeed(true)}
    else if(d.community){closeLiveDrops();openHub(d.community)}
    else if(d.user){closeLiveDrops();openUser(d.user)}
    else if(d.openPost){await openPostById(d.openPost)}
    else if(t.hasAttribute("data-load-more"))await loadFeed(false);
    else if(d.toggleComments){commentReplyTo=null;commentsModal(d.toggleComments)}
    else if(d.commentReply){const[pid,cid,...nm]=d.commentReply.split(":");commentReplyTo={id:cid,name:nm.join(":")||"Member"};commentsModal(pid);setTimeout(()=>document.querySelector(".comments-modal-form input")?.focus(),60)}
    else if(t.hasAttribute("data-comment-reply-cancel")){commentReplyTo=null;if(commentModalPost)commentsModal(commentModalPost)}
    else if(d.commentLike){if(!requireAuth())return;const[pid,cid]=d.commentLike.split(":");
      const r=await post(`/pulse/comments/${cid}/like`,{});const c=(state.comments[pid]||[]).find(x=>String(x.id)===String(cid));
      if(c){c.likes=r.likes;c.liked_by_me=r.liked}commentsModal(pid)}
    else if(d.reloadComments){delete state.comments[d.reloadComments];render();fetchComments(d.reloadComments)}
    else if(d.profileList){const[kind,uid]=d.profileList.split(":");profileListModal(kind,uid)}
    else if(d.shareProfile){
      const url=location.href.split("#")[0]+"#user-"+d.shareProfile;
      if(navigator.share)await navigator.share({title:"Grit&Gigs PULSE profile",url}).catch(()=>{});
      else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Profile link copied")}
    }
    else if(d.share){shareSheet(d.share)}
    else if(d.shareTo){if(shareState){const id=String(d.shareTo);
      if(shareState.selected.has(id))shareState.selected.delete(id);
      else if(shareState.selected.size>=10){toast("You can share with up to 10 people");return}
      else shareState.selected.add(id);
      renderShareList()}}
    else if(d.shareCopy){
      const url=location.href.split("#")[0]+"#post-"+d.shareCopy;
      if(navigator.share)await navigator.share({title:"Grit&Gigs PULSE",url}).catch(()=>{});
      else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Link copied")}
    }
    else if(d.shareSend){
      if(!shareState||!shareState.selected.size)return;
      const note=($("#shareNote")?.value||"").trim();
      const r=await busy(t,()=>post(`/pulse/posts/${d.shareSend}/share`,
        {recipientIds:[...shareState.selected],note}));
      const n=r?.shared||shareState.selected.size;
      shareState=null;closeModal();invalidate("messages");
      toast(n===1?"Post shared in Messages":"Post shared with "+n+" people");
    }
    else if(t.hasAttribute("data-share-score")){
      const url=location.href.split("#")[0]+"#gritscore-"+(myId()||"");
      if(navigator.share)await navigator.share({title:"My GritScore proof",url}).catch(()=>{});
      else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Proof card link copied")}
    }
    else if(t.hasAttribute("data-scroll-team-invite")){document.querySelector("#teamForm")?.scrollIntoView({behavior:"smooth",block:"center"});setTimeout(()=>document.querySelector("#teamForm input[name=email]")?.focus(),350)}
    else if(d.bizTab){state.bizTab=d.bizTab;setHash("business-"+d.bizTab,true);render()}
    else if(d.adminTab){state.adminTab=d.adminTab;render()}
    else if(d.thread){openThread(d.thread);window.scrollTo({top:0})}
    else if(t.hasAttribute("data-close-thread")){state.thread=null;invalidate("messages");render()}
    else if(d.notif){try{openNotification(JSON.parse(d.notif))}catch(err){toast("Could not open that notification")}}
    else if(d.mission)missionModal(d.mission);
    else if(d.submitMission)evidenceModal(d.submitMission);
    else if(d.messageUser)openThread(d.messageUser);
    else if(d.msgActions){const r=t.getBoundingClientRect();openMsgMenu(d.msgActions,r.left,r.bottom+6)}
    else if(d.msgReact){const[mid,reaction]=d.msgReact.split(":");await reactToMsg(mid,reaction)}
    else if(d.msgReply){const m=findThreadMsg(d.msgReply);closeMsgMenu();
      state.msgReply={id:d.msgReply,name:String(m?.sender_id||"")===String(myId())?"yourself":"message",
        preview:m?.body||(m?.attachment?(m.attachment.kind==="post"?"Shared post":m.attachment.kind==="image"?"Photo":m.attachment.kind==="video"?"Video":m.attachment.name||"File"):"")};
      render();setTimeout(()=>document.querySelector(".msg-composer textarea")?.focus(),40)}
    else if(t.hasAttribute("data-msg-reply-cancel")){state.msgReply=null;render()}
    else if(t.hasAttribute("data-msg-attach-remove")){state.msgAttach=null;render()}
    else if(d.msgCopy){const m=findThreadMsg(d.msgCopy);closeMsgMenu();
      if(navigator.clipboard)await navigator.clipboard.writeText(m?.body||"");
      else{const ta=document.createElement("textarea");ta.value=m?.body||"";document.body.appendChild(ta);ta.select();document.execCommand("copy");ta.remove()}
      toast("Copied")}
    else if(d.msgForward){closeMsgMenu();forwardModal(d.msgForward)}
    else if(d.forwardTo){const[mid,to]=d.forwardTo.split(":");await busy(t,()=>post(`/pulse/messages/${mid}/forward`,{recipientIds:[to]}));
      closeModal();invalidate("messages");render();toast("Forwarded")}
    else if(d.msgSave){closeMsgMenu();await saveMsgAttachment(findThreadMsg(d.msgSave))}
    else if(d.msgMedia){const m=findThreadMsg(d.msgMedia);if(m)msgMediaModal(m)}
    else if(d.report){const[type,id]=d.report.split(/:(.+)/);reportModal(type,id)}
    else if(d.dispute)disputeModal(d.dispute);
    else if(t.hasAttribute("data-create-community"))communityModal();
    else if(d.editCommunity){const c=state.communities.find(x=>String(x.id||x.slug)===String(d.editCommunity));communityModal(c||{id:d.editCommunity})}
    else if(d.editPost){const p=findPost(d.editPost);if(p)editPostModal(p)}
    else if(d.editCampaign){const c=asList(state.cache.campaigns).find(x=>String(x.id)===String(d.editCampaign));if(c)editCampaignModal(c)}
    else if(d.campaignAnalytics)analyticsModal(d.campaignAnalytics);
    else if(d.adminUser)adminUserModal(d.adminUser,d.currentRole,d.currentStatus);
    else if(d.missionCat!==undefined){state.missionFilter.category=d.missionCat;render();loadMissions()}
    else if(t.hasAttribute("data-clear-mission-filter")){state.missionFilter={q:"",category:"",minReward:"",sort:""};render();loadMissions()}
    else if(d.retry){invalidate(d.retry);render()}
    else if(t.hasAttribute("data-retry-missions")){state.missionsError=null;loadMissions()}
    else if(t.hasAttribute("data-forgot")){
      const email=await pulsePrompt("Enter your account email for a password reset link","you@example.com");
      if(email){await post("/auth/forgot-password",{email}).catch(()=>{});toast("If that email exists, a reset link has been sent")}
    }
    else if(t.hasAttribute("data-logout")){
      await post("/auth/logout",{refreshToken:localStorage.getItem("se_refresh")}).catch(()=>{});
      localStorage.removeItem("se_token");localStorage.removeItem("se_refresh");localStorage.removeItem("se_user");localStorage.removeItem(DRAFT_KEY);location.reload();
    }
    /* --- writes below: server first --- */
    else if(d.join){
      if(!requireAuth())return;
      const r=await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(d.join)}/join`,{}));
      const st=r?.status??null;
      state.joined=st==="MEMBER"?[...new Set([...state.joined,d.join])]:state.joined.filter(x=>x!==d.join);
      state.hubRequested=st==="PENDING"?[...new Set([...state.hubRequested,d.join])]:state.hubRequested.filter(x=>x!==d.join);
      const c=state.communities.find(x=>x.slug===d.join);
      if(c){c.joined=st==="MEMBER";c.requested=st==="PENDING";if(r?.members!==undefined)c.members=r.members}
      invalidatePrefix("communities:");invalidate("hubJoinRequests");render();
      toast(r?.action==="requested"?"Join request sent. You can post after the hub owner accepts."
        :r?.action==="cancelled"?"Join request cancelled"
        :r?.action==="left"?"Left hub":"Hub joined");
    }
    else if(d.hubRespond){
      if(!requireAuth())return;
      const[slug,uid,v]=d.hubRespond.split(":");
      const r=await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(slug)}/join-requests/${uid}/respond`,{accept:v==="1"}));
      if(r&&r.unreadNotifications!==undefined)state.unread.notifications=Number(r.unreadNotifications);
      if(state.cache.hubJoinRequests)state.cache.hubJoinRequests.incoming=asList(state.cache.hubJoinRequests.incoming).filter(x=>!(x.slug===slug&&String(x.user_id)===String(uid)));
      Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>asList(state.cache[k]?.notifications||state.cache[k]).forEach(n=>{if(n.type==="PULSE_HUB_JOIN_REQUEST"&&n.hub_slug===slug&&String(n.actor_id)===String(uid)){n.request_pending=false;n.is_read=true}}));
      const c=state.communities.find(x=>x.slug===slug);
      if(c&&r?.members!==undefined)c.members=r.members;
      invalidatePrefix("communities:");invalidate("hubJoinRequests");
      render();toast(v==="1"?"Join request accepted":"Join request rejected");
    }
    else if(d.leaveCommunity){
      if(!await pulseConfirm("Leave this hub?","Leave hub"))return;
      await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(d.leaveCommunity)}/leave`,{}));
      const c=state.communities.find(x=>String(x.id||x.slug)===String(d.leaveCommunity));
      if(c){state.joined=state.joined.filter(x=>x!==c.slug);state.hubRequested=state.hubRequested.filter(x=>x!==c.slug);c.joined=false;c.requested=false}
      render();toast("Left hub");
    }
    else if(d.deleteCommunity){
      if(!await pulseConfirm("Delete this hub? This cannot be undone.","Delete hub",true))return;
      await busy(t,()=>api(`/pulse/communities/${encodeURIComponent(d.deleteCommunity)}`,{method:"DELETE"}));
      state.communities=state.communities.filter(x=>String(x.id||x.slug)!==String(d.deleteCommunity));
      state.community=null;go("communities");toast("Hub deleted");
    }
    else if(d.like){
      if(!requireAuth())return;
      const p=findPost(d.like);
      const r=await busy(t,()=>post(`/pulse/posts/${d.like}/like`,{}));
      if(p){p.liked_by_me=r?.liked??!p.liked_by_me;p.likes=r?.likes??(Number(p.likes||0)+(p.liked_by_me?1:-1))}
      render();
    }
    else if(d.vote){
      if(!requireAuth())return;
      const[id,v]=d.vote.split(":");const p=findPost(id);
      const prev=p?(p.my_vote||0):0;const next=prev===Number(v)?0:Number(v);
      const r=await busy(t,()=>post(`/pulse/posts/${id}/vote`,{value:next}));
      if(p){p.my_vote=r?.myVote??r?.my_vote??next;p.votes=r?.votes!==undefined?r.votes:Number(p.votes||0)+(p.my_vote-prev)}
      render();
    }
    else if(d.pollVote){
      if(!requireAuth())return;
      const[id,idx]=d.pollVote.split(":");const p=findPost(id);
      const r=await busy(t,()=>post(`/pulse/posts/${id}/poll/vote`,{optionIndex:Number(idx)}));
      if(p){p.my_poll_vote=r?.myVote??Number(idx);
        if(r?.poll)p.poll=r.poll;
        else if(r?.poll_votes)p.poll_votes=r.poll_votes;
      }
      render();toast("Vote counted");
    }
    else if(d.saveMission){
      if(!requireAuth())return;
      const r=await busy(t,()=>post(`/pulse/missions/${d.saveMission}/save`,{}));
      const saved=r?.saved??!state.savedMissionIds.map(String).includes(String(d.saveMission));
      state.savedMissionIds=saved?[...new Set([...state.savedMissionIds,d.saveMission])]
        :state.savedMissionIds.filter(x=>String(x)!==String(d.saveMission));
      state.missions.forEach(m=>{if(String(m.id)===String(d.saveMission))m.saved=saved});
      (state.homePicks||[]).forEach(m=>{if(String(m.id)===String(d.saveMission))m.saved=saved});
      invalidatePrefix("saved:");render();toast(saved?"Mission saved":"Removed from saved");
    }
    else if(d.saveCommunity){
      if(!requireAuth())return;
      const r=await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(d.saveCommunity)}/save`,{}));
      const saved=r?.saved??!state.savedCommunitySlugs.includes(d.saveCommunity);
      state.savedCommunitySlugs=saved?[...new Set([...state.savedCommunitySlugs,d.saveCommunity])]
        :state.savedCommunitySlugs.filter(x=>x!==d.saveCommunity);
      state.communities.forEach(c=>{if(c.slug===d.saveCommunity)c.saved=saved});
      (state.homeSuggested||[]).forEach(c=>{if(c.slug===d.saveCommunity)c.saved=saved});
      invalidatePrefix("saved:");invalidatePrefix("communities:");render();
      toast(saved?"Hub saved":"Removed from saved");
    }
    else if(t.hasAttribute("data-wallet-more")){
      const cur=state.walletTx||asList(state.cache.wallet?.transactions);
      const r=await busy(t,()=>api(`/pulse/wallet/transactions?limit=50&offset=${cur.length}`));
      const rows=asList(r?.transactions||r);
      state.walletTx=[...cur,...rows.filter(x=>!cur.some(y=>String(y.id)===String(x.id)))];
      state.walletHasMore=r?.hasMore;
      render();if(!rows.length||r?.hasMore===false)toast("No more transactions");
    }
    else if(d.save){
      if(!requireAuth())return;
      const wasSaved=isPostSaved(findPost(d.save)||{id:d.save});
      const r=await busy(t,()=>post(`/pulse/posts/${d.save}/save`,{}));
      const saved=typeof r?.saved==="boolean"?r.saved:!wasSaved;
      syncPostSavedState(d.save,saved);
      invalidatePrefix("saved:");render();toast(saved?"Saved to your profile":"Removed from saved");
    }
    else if(t.hasAttribute("data-followback-dismiss")){state.followBackPrompt=null;render()}
    else if(d.followRespond){
      if(!requireAuth())return;
      const[uid,v]=d.followRespond.split(":");
      const reqName=asList(state.cache.followRequests?.incoming).find(u=>String(u.id)===String(uid))?.name
        ||state.cache["user:"+uid]?.user?.name||state.cache["user:"+uid]?.name||null;
      const r=await busy(t,()=>post(`/pulse/users/${uid}/follow/respond`,{accept:v==="1"}));
      if(v==="1"){state.followerIds=[...new Set([...state.followerIds,uid])];
        state.followBackPrompt=followStateOf({id:uid})?null:{id:uid,name:reqName}}
      if(r&&r.unreadNotifications!==undefined)state.unread.notifications=Number(r.unreadNotifications);
      Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>asList(state.cache[k]?.notifications||state.cache[k]).forEach(n=>{if(String(n.actor_id)===String(uid)){n.request_pending=false;n.is_read=true}}));
      if(state.cache.followRequests)state.cache.followRequests.incoming=asList(state.cache.followRequests.incoming).filter(u=>String(u.id)!==String(uid));
      if(state.cache["user:"+uid]){state.cache["user:"+uid].incomingRequestPending=false;if(state.cache["user:"+uid].stats)state.cache["user:"+uid].stats.incoming_request_pending=false}
      invalidate("followRequests");
      render();toast(v==="1"?"Follow request accepted":"Follow request rejected");
    }
    else if(d.follow){
      if(!requireAuth())return;
      const r=await busy(t,()=>post(`/pulse/users/${d.follow}/follow`,{}));
      const status=r?.status??null;
      const apply=u=>{if(!u)return;u.follow_status=status;u.is_following=status==="ACCEPTED";if(r?.followers!==undefined){u.followers_count=r.followers;u.followers=r.followers}};
      if(state.cache["user:"+d.follow]){apply(state.cache["user:"+d.follow]);apply(state.cache["user:"+d.follow].user);
        if(state.cache["user:"+d.follow].stats){state.cache["user:"+d.follow].stats.follow_status=status;state.cache["user:"+d.follow].stats.is_following=status==="ACCEPTED";if(r?.followers!==undefined)state.cache["user:"+d.follow].stats.followers=r.followers}}
      state.leaderboard.forEach(x=>{if(String(x.id)===String(d.follow))apply(x)});
      asList(state.explore?.people).forEach(x=>{if(String(x.id)===String(d.follow))apply(x)});
      state.following=status==="ACCEPTED"?[...new Set([...state.following,d.follow])]:state.following.filter(x=>String(x)!==String(d.follow));
      state.requested=status==="PENDING"?[...new Set([...state.requested,d.follow])]:state.requested.filter(x=>String(x)!==String(d.follow));
      if(state.followBackPrompt&&String(state.followBackPrompt.id)===String(d.follow)&&status)state.followBackPrompt=null;
      render();toast(status==="PENDING"?"Follow request sent":r?.action==="cancelled"?"Follow request cancelled":"Unfollowed");
    }
    else if(d.deletePost){
      if(!await pulseConfirm("Delete this post? This cannot be undone.","Delete post",true))return;
      await busy(t,()=>api(`/pulse/posts/${d.deletePost}`,{method:"DELETE"}));
      state.posts=state.posts.filter(p=>String(p.id)!==String(d.deletePost));invalidatePrefix("saved:");
      render();toast("Post deleted");
    }
    else if(d.accept){
      if(!requireAuth())return;
      await busy(t,()=>post(`/pulse/missions/${d.accept}/accept`,{}));
      state.joinedMissionIds=[...new Set([...(state.joinedMissionIds||[]),String(d.accept)])];
      state.missions=state.missions.filter(x=>String(x.id)!==String(d.accept));if(state.homePicks)state.homePicks=state.homePicks.filter(x=>String(x.id)!==String(d.accept));closeModal();invalidatePrefix("myMissions:");invalidatePrefix("saved:");invalidate("myMissionsSummary");toast("Mission accepted");go("mymissions");
    }
    else if(t.hasAttribute("data-notif-read")){
      await busy(t,()=>post("/pulse/notifications/read",{all:true}));
      state.unread.notifications=0;
      Object.keys(state.cache).filter(k=>k.startsWith("notifications:")).forEach(k=>asList(state.cache[k]?.notifications||state.cache[k]).forEach(r=>r.is_read=true));
      render();toast("All notifications marked read");
    }
    else if(t.hasAttribute("data-evidence-nav")){const n=evLightbox.idx+Number(d.evidenceNav||0);if(n>=0&&n<evLightbox.urls.length)await openEvidencePreview(evLightbox.urls,n)}
    else if(d.evidenceLink){
      const href=normalizePublicLink(d.evidenceLink);
      if(!href){toast("That evidence link is not a valid public link",true);return}
      if(evKind("",href)==="file")window.open(href,"_blank","noopener noreferrer");else await openEvidencePreview([href],0)}
    else if(d.evidence){let urls=[d.evidence];try{const g=JSON.parse(d.evidenceGroup||"[]");if(Array.isArray(g)&&g.length)urls=g}catch(e){}await openEvidencePreview(urls,Number(d.evidenceIdx||0))}
    else if(d.payCampaign)await payCampaign(d.payCampaign);
    else if(d.payWallet)await payCampaign(d.payWallet,"wallet");
    else if(d.review){
      const[id,v]=d.review.split(":");
      const box=t.closest("[data-approve-box]");
      const checklist=box?[...box.querySelectorAll("[data-approve-check]:checked")].map(x=>x.dataset.approveCheck):[];
      if(v==="1"&&box&&checklist.length<box.querySelectorAll("[data-approve-check]").length){toast("Tick every approval check first");return}
      if(v!=="1"){if(t.disabled)return;t.disabled=true;
        const okReject=await pulseConfirm("Reject this submission? The contributor will not be paid for it and the escrow stays with the campaign.","Reject submission",true);
        t.disabled=false;if(!okReject)return}
      await busy(t,()=>post(`/pulse/submissions/${id}/review`,{approve:v==="1",checklist}));
      invalidate("bizSubs","campaigns","bizDash","admin:submissions","me","wallet","gritscore");invalidatePrefix("myMissions:");invalidate("myMissionsSummary");state.walletTx=null;
      render();toast(v==="1"?"Approved, wallet credited":"Rejected");
    }
    else if(d.closeCampaign){
      if(!await pulseConfirm("Close this campaign? Unused escrow will be refunded as the server calculates.","Close campaign",true))return;
      const r=await busy(t,()=>post(`/pulse/campaigns/${d.closeCampaign}/close`,{}));
      invalidate("campaigns","bizBilling","bizDash","me","wallet");state.walletTx=null;render();
      toast(r?.refunded!==undefined?`Campaign closed. Refunded ${rs(r.refunded)}`:"Campaign closed");
    }
    else if(d.campaignCsv)await busy(t,()=>downloadCsv(`/pulse/campaigns/${d.campaignCsv}/report.csv`,"pulse-campaign-report.csv"));
    else if(d.resendInvite){
      const r=await busy(t,()=>post(`/pulse/business/team/invites/${d.resendInvite}/resend`,{}));
      invalidate("bizTeam");render();toast(r?.message||"Invite resent");
    }
    else if(d.cancelInvite){
      if(!await pulseConfirm("Cancel this pending invite? The email link will stop working.","Cancel invite",true))return;
      await busy(t,()=>api(`/pulse/business/team/invites/${d.cancelInvite}`,{method:"DELETE"}));
      invalidate("bizTeam");render();toast("Invite cancelled");
    }
    else if(d.teamInviteRespond){
      if(!teamInviteToken)return;
      const r=await busy(t,()=>post(`/pulse/business/team/invite/${encodeURIComponent(teamInviteToken)}/respond`,{action:d.teamInviteRespond}));
      clearTeamInvite();invalidate("bizTeam","bizDash","bizProfile");
      if(r?.accepted){state.bizTab="team";toast("Welcome to the team");go("business","business-team")}
      else{closeModal();toast("Invite declined");render()}
    }
    else if(t.hasAttribute("data-invite-open-business")){clearTeamInvite();state.bizTab="team";go("business","business-team")}
    else if(d.removeTeam){
      if(!await pulseConfirm("Remove this team member?","Remove member",true))return;
      await busy(t,()=>api(`/pulse/business/team/${d.removeTeam}`,{method:"DELETE"}));
      invalidate("bizTeam");render();toast("Team member removed");
    }
    else if(d.subscription){
      if(t.disabled)return;
      t.disabled=true;
      try{
        const price=Number(state.cache.bizBilling?.proPrice||state.cache.bizBilling?.plans?.pro||999);
        if(!await pulseConfirm(`Upgrade to Business Pro for ${rs(price)} for 30 days? It is paid from your wallet. No auto-renewal — it simply ends after 30 days unless you upgrade again.`,"Upgrade · "+rs(price)))return;
        const r=await busy(t,()=>post("/pulse/business/subscription",{plan:d.subscription}));
        invalidate("bizBilling","bizPlan","bizDash","bizTeam","wallet","me");state.walletTx=null;render();
        toast(r?.message||"Business Pro active for 30 days");
      }finally{if(document.body.contains(t))t.disabled=false}
    }
    else if(d.verifyBusiness){
      const[id,v]=d.verifyBusiness.split(":");
      await busy(t,()=>post(`/pulse/admin/businesses/${id}/verify`,{status:v==="1"?"VERIFIED":"REJECTED"}));
      invalidatePrefix("admin:");render();toast(v==="1"?"Business verified":"Verification rejected");
    }
    else if(d.saveFeeTiers!==undefined){
      const tiers=[...document.querySelectorAll("[data-fee-free]")].map(el=>{const i=el.dataset.feeFree;
        const up=document.querySelector(`[data-fee-upto="${i}"]`)?.value;
        return {upTo:up===""||up==null?null:Number(up),freePct:Number(el.value),
          proPct:Number(document.querySelector(`[data-fee-pro="${i}"]`)?.value)}});
      await busy(t,()=>api("/pulse/admin/fee-tiers",{method:"PUT",body:JSON.stringify({tiers})}));
      invalidatePrefix("admin:");invalidate("bizPlan","bizBilling");render();toast("Fee tiers saved for new campaigns");
    }
    else if(d.adminCloseMission){
      if(!await pulseConfirm("Close this mission?","Close mission",true))return;
      await busy(t,()=>post(`/pulse/admin/missions/${d.adminCloseMission}/close`,{}));
      invalidatePrefix("admin:");render();toast("Mission closed");
    }
    else if(d.resolveReport){
      const[id,resolution]=d.resolveReport.split(/:(.+)/);
      const label={remove:"remove the reported content",suspend_user:"suspend the reported user",dismiss:"dismiss this report"}[resolution]||"resolve this report";
      if(t.disabled)return;t.disabled=true;
      const okReport=await pulseConfirm(`Are you sure you want to ${label}?`,"Confirm",resolution!=="dismiss");
      t.disabled=false;if(!okReport)return;
      await busy(t,()=>post(`/pulse/admin/reports/${id}/resolve`,{action:resolution}));
      invalidatePrefix("admin:");render();toast("Report resolved");
    }
    else if(d.copyGg){
      try{if(navigator.clipboard)await navigator.clipboard.writeText(d.copyGg);else throw new Error("no clipboard");toast("GG ID copied: "+d.copyGg)}
      catch(e){toast("Copy failed — GG ID: "+d.copyGg)}
    }
    else if(d.copyUpi){
      if(navigator.clipboard)await navigator.clipboard.writeText(d.copyUpi);
      toast("UPI id copied");
    }
    else if(d.adminWithdraw){
      const[id,action]=d.adminWithdraw.split(":");
      if(action==="confirm"&&!await pulseConfirm("UPI-la net amount anuppittiya? Confirm panna payout completed aagum."))return;
      if(action==="reject"&&!await pulseConfirm("Reject panna full amount user wallet-ku return aagum. Confirm?"))return;
      const r=await busy(t,()=>post(`/pulse/admin/withdrawals/${id}/${action}`,{}));
      invalidatePrefix("admin:");invalidate("wallet");state.walletTx=null;render();
      toast(action==="confirm"?`Payout confirmed, ${rs(r.netAmount)} paid in full`:"Withdrawal rejected and refunded");
    }
    else if(d.adminHubDelete){
      if(!await pulseConfirm("Delete this hub? This cannot be undone.","Delete hub",true))return;
      await busy(t,()=>api(`/pulse/admin/hubs/${d.adminHubDelete}`,{method:"DELETE"}));
      invalidatePrefix("admin:");invalidatePrefix("communities:");render();toast("Hub deleted");
    }
    else if(d.adminPostRemove){
      if(!await pulseConfirm("Remove this post?","Remove post",true))return;
      await busy(t,()=>post(`/pulse/admin/posts/${d.adminPostRemove}/remove`,{}));
      invalidatePrefix("admin:");render();toast("Post removed");
    }
    else if(d.resolveDispute){
      const[id,resolution]=d.resolveDispute.split(/:(.+)/);
      if(t.disabled)return;t.disabled=true;
      const okDispute=await pulseConfirm(`Resolve this dispute as "${resolution}"? This decision is recorded for the contributor and the business.`,"Resolve dispute",/reject/i.test(resolution));
      t.disabled=false;if(!okDispute)return;
      await busy(t,()=>post(`/pulse/admin/disputes/${id}/resolve`,{resolution}));
      invalidatePrefix("admin:");render();toast("Dispute resolved");
    }
  }catch(err){if(!err._shown)toast(err.message||"Something went wrong",true)}
});
document.addEventListener("dblclick",async e=>{
  const m=e.target.closest("[data-media]");if(!m||!signedIn())return;
  const p=findPost(m.dataset.media);if(!p||p.liked_by_me)return;
  const h=m.querySelector(".heart-pop");
  try{const r=await post(`/pulse/posts/${p.id}/like`,{});
    p.liked_by_me=r?.liked??true;p.likes=r?.likes??(Number(p.likes||0)+1);
    if(h){h.classList.remove("pop");void h.offsetWidth;h.classList.add("pop")}
    setTimeout(render,450);
  }catch(err){toast(err.message)}
});

document.addEventListener("click",e=>{
  const rm=e.target.closest?.("[data-file-remove]");if(!rm)return;
  const box=rm.closest("[data-file-drop]"),input=box?.querySelector(".file-drop-input");if(!input)return;
  e.preventDefault();e.stopPropagation();
  setDropFiles(input,[...(input.files||[])].filter((_,i)=>i!==Number(rm.dataset.fileRemove)));updateHubIdentityPreview(input);
},true);
document.addEventListener("dragover",e=>{
  const box=e.target.closest?.("[data-file-drop]");if(!box)return;
  e.preventDefault();box.classList.add("drag-over");
});
document.addEventListener("dragleave",e=>{
  const box=e.target.closest?.("[data-file-drop]");
  if(box&&!box.contains(e.relatedTarget))box.classList.remove("drag-over");
});
document.addEventListener("drop",e=>{
  const box=e.target.closest?.("[data-file-drop]");if(!box)return;
  e.preventDefault();box.classList.remove("drag-over");
  const input=box.querySelector(".file-drop-input");
  if(input&&e.dataTransfer?.files?.length)setDropFiles(input,e.dataTransfer.files);
});
document.addEventListener("change",async e=>{
  if(e.target.classList?.contains("file-drop-input")){renderFileDrop(e.target);updateHubIdentityPreview(e.target);return}
  if(e.target.id==="msgFile"&&e.target.files?.length){
    const file=e.target.files[0];
    try{toast("Uploading...");
      const fd=new FormData();fd.append("file",file);
      const d=await api("/pulse/uploads?purpose=message",{method:"POST",body:fd});
      const up=(d.files||[])[0];if(!up)throw new Error("Upload finished but no file came back");
      state.msgAttach={url:up.url||up.ref,kind:up.kind,name:up.originalName||file.name,mimeType:up.mimeType||file.type,size:up.size||file.size};
      render();setTimeout(()=>document.querySelector(".msg-composer textarea")?.focus(),40);
    }catch(err){toast(err.message)}
    return}
  if(e.target.id==="pollToggle"){const b=document.getElementById("pollBody");if(b)b.hidden=!e.target.checked;return}
  const input=e.target.closest("[data-avatar-upload]");if(!input||!input.files?.length)return;
  try{
    toast("Uploading photo...");
    const d=await uploadFile(input.files[0],"/pulse/me/avatar","file");
    const photoUrl=typeof d==="string"?d:(d?.url||d?.avatar_url||d?.avatar||d?.profile_photo);
    if(photoUrl){if(state.me?.user){state.me.user.avatar_url=photoUrl;state.me.user.profile_photo=photoUrl;state.me.user.avatar=photoUrl}if(state.cache.meFull?.user){state.cache.meFull.user.avatar_url=photoUrl;state.cache.meFull.user.profile_photo=photoUrl;state.cache.meFull.user.avatar=photoUrl}}
    invalidate("me");invalidate("meFull");render();toast("Profile photo updated");
  }catch(err){toast(err.message)}
});

/* ---------- Forms: one write each, server response drives the UI ---------- */
document.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target.matches?.("#campaignForm input:not([type=file])")){e.preventDefault();toast("Review the campaign, then tap Create and pay or Save draft.")}
});
document.addEventListener("submit",async e=>{
  const f=e.target;
  const missing=[...f.querySelectorAll("[data-file-required]")].find(i=>!i.files?.length);
  if(missing){e.preventDefault();toast("Please add the required file first",true);
    missing.closest("[data-file-drop]")?.scrollIntoView({behavior:"smooth",block:"center"});
    missing.closest("[data-file-drop]")?.classList.add("file-error");
    setTimeout(()=>missing.closest("[data-file-drop]")?.classList.remove("file-error"),2400);return}
  const d=new FormData(f);
  const btn=f.querySelector("button[type=submit],button:not([type])");
  /* Drafts are cleared only after the submit actually succeeds. */
  const draftKeys=[...f.querySelectorAll("input,textarea,select")].map(el=>fieldKey(el));
  const run=async fn=>{e.preventDefault();if(f.dataset.submitting)return;f.dataset.submitting="1";
    const btns=[...f.querySelectorAll("button[type=submit],button:not([type])")];btns.forEach(b=>b.disabled=true);
    try{const r=await fn();if(r!==false){clearDraftKeys(draftKeys);clearDraftsFor(f);}}
    catch(err){if(!err._shown)toast(err.message||"Something went wrong",true)}
    finally{delete f.dataset.submitting;btns.forEach(b=>b.disabled=false)}};
  if(f.id==="loginForm")return run(async()=>{
    const r=await post("/auth/login",{email:d.get("email"),password:d.get("password")});
    localStorage.setItem("se_token",r.accessToken);if(r.refreshToken)localStorage.setItem("se_refresh",r.refreshToken);
    closeModal();toast("Welcome back");location.reload();
  });
  if(f.id==="signupForm")return run(async()=>{
    const r=await post("/auth/register",{firstName:d.get("firstName"),lastName:d.get("lastName"),email:d.get("email"),phone:d.get("phone"),password:d.get("password")});
    modal(`<div class="auth-hero auth-hero-otp"><div class="otp-shield">${icon("shield")}</div><div class="auth-brand"><img src="/pulse/logo.png?v=brand-lime-105" alt="Grit&Gigs PULSE"></div></div>${modalHead("Verify email","Enter the code")}
     <p class="auth-sub">We sent a 6-digit code to <strong>${esc(r.email)}</strong>.</p>
     <form class="form" id="otpForm" data-email="${esc(r.email)}" data-token="${esc(r.signupToken||"")}">
     <div class="field"><label>Verification code</label><input class="otp-input" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="------" required><small class="auth-hint">Check spam or promotions if you do not see it.</small></div>
     <button class="btn auth-submit">Verify and enter PULSE</button></form>
     <div class="auth-trust"><span>Your account stays protected</span><span>Proof-based GritScore</span></div>`,"modal-auth modal-otp");
  });
  if(f.id==="otpForm")return run(async()=>{
    const v=await post("/auth/verify-signup",{email:f.dataset.email,otp:d.get("otp"),signupToken:f.dataset.token});
    localStorage.setItem("se_token",v.accessToken);if(v.refreshToken)localStorage.setItem("se_refresh",v.refreshToken);
    closeModal();toast("Account ready");location.reload();
  });
  if(f.dataset.commentForm)return run(async()=>{
    if(!requireAuth())return false;
    const id=f.dataset.commentForm,text=String(d.get("text")||"").trim();if(!text)return false;
    const c=await post(`/pulse/posts/${id}/comments`,{content:text,...(commentReplyTo&&commentModalPost===id?{parentId:commentReplyTo.id}:{})});commentReplyTo=null;
    state.openComments[id]=true;
    if(state.comments[id]===undefined||state.comments[id]===null)await fetchComments(id);
    else{state.comments[id]=[...state.comments[id],c?.comment||c||{content:text,author_name:state.me?.user?.first_name,created_at:new Date().toISOString()}];
      const p=findPost(id);if(p)p.comment_count=Number(p.comment_count||0)+1;render()}
    if(commentModalPost===id)commentsModal(id);
    toast("Comment posted");
  });
  if(f.id==="createForm"||f.id==="askForm")return run(async()=>{
    if(!requireAuth())return false;
    let media=[];
    const files=f.querySelector('input[name="mediaFiles"]')?.files;
    if(files&&files.length){toast("Uploading media...");for(const file of files)media.push({url:await uploadFile(file),type:file.type.startsWith("video")?"video":"image"})}
    const pollOn=document.getElementById("pollToggle")?.checked;
    const pollOptions=pollOn?[...f.querySelectorAll('input[name="pollOption"]')].map(i=>i.value.trim()).filter(Boolean):[];
    if(pollOptions.length===1)throw new Error("A poll needs at least 2 options");
    const created=await post("/pulse/posts",{title:d.get("title"),body:d.get("body")||"",community:d.get("community"),
      kind:f.id==="askForm"?"QUESTION":"POST",...(media.length?{media}:{}),...(pollOptions.length?{poll:{question:String(d.get("title")||""),options:pollOptions}}:{})});
    const newPost=created?.post||created;
    if(newPost&&newPost.id)state.posts=[newPost,...state.posts.filter(p=>String(p.id)!==String(newPost.id))];
    state.community=null;toast(f.id==="askForm"?"Question posted":"Post published");go("home");loadFeed(true);
  });
  if(f.id==="editPostForm")return run(async()=>{
    const updated=await api(`/pulse/posts/${f.dataset.id}`,{method:"PATCH",body:JSON.stringify({title:d.get("title"),body:d.get("body")})});
    const p=findPost(f.dataset.id);
    if(p){p.title=d.get("title");p.body=d.get("body");p.edited_at=(updated?.post||updated)?.edited_at||new Date().toISOString()}
    closeModal();render();toast("Post updated");
  });
  if(f.id==="communityForm")return run(async()=>{
    const payload={title:d.get("title"),category:d.get("category")||"",city:String(d.get("city")||"").trim(),description:d.get("description")||""};
    const avatarFile=f.querySelector('input[name="hubAvatar"]')?.files?.[0];
    const bannerFile=f.querySelector('input[name="hubBanner"]')?.files?.[0];
    if(avatarFile)payload.avatarUrl=await uploadFile(avatarFile,"/pulse/uploads?purpose=avatar");
    else if(d.get("removeHubAvatar"))payload.avatarUrl=null;
    if(bannerFile)payload.bannerUrl=await uploadFile(bannerFile,"/pulse/uploads?purpose=avatar");
    else if(d.get("removeHubBanner"))payload.bannerUrl=null;
    if(f.dataset.id){
      const updated=await api(`/pulse/communities/${encodeURIComponent(f.dataset.id)}`,{method:"PATCH",body:JSON.stringify(payload)});
      const uc=updated?.community||updated;
      if(uc&&uc.slug)state.communities=state.communities.map(x=>String(x.slug).toLowerCase()===String(uc.slug).toLowerCase()?{...x,...normCommunity({...x,...uc})}:x);
      toast("Hub updated");
    }else{
      payload.slug=String(d.get("slug")||"").trim().toLowerCase();payload.name="h/"+payload.slug;
      const created=await post("/pulse/communities",payload);
      const c=created?.community||created;
      if(c&&(c.slug||payload.slug))state.communities=[{id:c.id,slug:c.slug||payload.slug,name:c.name||payload.name,
        title:c.title||payload.title,members:c.members??1,description:c.description||payload.description,category:c.category||payload.category||"",city:c.city||payload.city||"",
        avatar_url:c.avatar_url||payload.avatarUrl||null,banner_url:c.banner_url||payload.bannerUrl||null,creator_id:c.creator_id||myId()},...state.communities];
      state.joined=[...new Set([...state.joined,payload.slug])];
      state.hubRequested=state.hubRequested.filter(x=>x!==payload.slug);
      toast("Hub created");
    }
    closeModal();invalidatePrefix("communities:");bootstrap();
  });
  if(f.id==="reportForm")return run(async()=>{
    await post("/pulse/reports",{targetType:f.dataset.targetType,targetId:f.dataset.targetId,
      reason:d.get("reason"),details:d.get("details")||undefined});
    closeModal();toast("Report sent to moderators");
  });
  if(f.id==="disputeForm")return run(async()=>{
    await post("/pulse/disputes",{submissionId:f.dataset.submission,reason:d.get("reason")});
    closeModal();invalidatePrefix("myMissions:");invalidate("myMissionsSummary");toast("Dispute submitted. The PULSE team will review it.");
  });
  if(f.id==="missionFilterForm")return run(async()=>{
    state.missionFilter={q:String(d.get("q")||"").trim(),category:String(d.get("category")||"").trim(),
      minReward:String(d.get("minReward")||""),sort:String(d.get("sort")||"")};
    await loadMissions();
  });
  if(f.id==="evidenceForm")return run(async()=>{
    const fail=(msg,el)=>{toast(msg,true);if(el){el.scrollIntoView({behavior:"smooth",block:"center"});
      el.classList.add("ev-error");setTimeout(()=>el.classList.remove("ev-error"),2600);
      const inp=el.matches("input,textarea,select")?el:el.querySelector("input,textarea,select");inp?.focus({preventScroll:true})}const err=new Error(msg);err._shown=true;throw err};
    const type=f.dataset.type||"Online";
    const summaryEl=f.querySelector('[name="summary"]');
    if(type!=="Survey"&&String(d.get("summary")||"").trim().length<10)
      fail("Write what you found (at least 10 characters)",summaryEl?.closest(".field")||summaryEl);
    const rawLink=String(d.get("link")||"").trim();
    const link=rawLink?normalizePublicLink(rawLink):"";
    if(rawLink&&!link)fail("Result link is not valid. Example: example.in/result",f.querySelector('[name="link"]')?.closest(".field"));
    const chosen=f.querySelector('input[name="files"]')?.files;
    if(type==="Online"&&!link&&!(chosen&&chosen.length))
      fail("Add your result link or a screenshot",f.querySelector('[name="link"]')?.closest(".field"));
    if(type==="Field (On-site)"){
      if(String(d.get("visitedPlace")||"").trim().length<2)fail("Enter the place/shop you visited",f.querySelector('[name="visitedPlace"]')?.closest(".field"));
    }
    if(type==="App Testing"&&String(d.get("device")||"").trim().length<2)
      fail("Enter your device model (example: Redmi Note 13)",f.querySelector('[name="device"]')?.closest(".field"));
    if(type==="Survey"){
      const groups=[...new Set([...f.querySelectorAll('input[type="radio"][required]')].map(r=>r.name))];
      const missingGroup=groups.find(g=>!f.querySelector(`input[name="${g}"]:checked`));
      if(missingGroup)fail("Select one option for every survey question",f.querySelector(`input[name="${missingGroup}"]`)?.closest(".field"));
      const textAreas=[...f.querySelectorAll("textarea[required]")];
      const emptyTa=textAreas.find(t=>!t.value.trim());
      if(emptyTa)fail("Answer every survey question",emptyTa.closest(".field"));
    }
    if(!f.querySelector('[name="genuine"]')?.checked)
      fail("Tick 'This evidence is genuine' to submit",f.querySelector(".check-row"));
    let files=[];
    if(chosen&&chosen.length){toast("Uploading evidence...");for(const file of chosen)files.push(await uploadFile(file,"/pulse/uploads?purpose=evidence"))}
    const answers=Array.from({length:Number(f.dataset.qcount||0)},(_,i)=>d.get("answer"+i));
    const fieldAnswers=Array.from({length:Number(f.dataset.fqcount||0)},(_,i)=>({selectedOption:d.get("fieldAnswer"+i)}));
    const surveyAnswers=Array.from({length:Number(f.dataset.sqcount||0)},(_,i)=>({selectedOption:d.get("surveyAnswer"+i)}));
    await post(`/pulse/missions/${f.dataset.id}/submit`,{summary:d.get("summary")||"",link:link||null,files,answers,
      selectedOption:d.get("selectedOption")||undefined,optionalText:d.get("optionalText")||undefined,
      ...(fieldAnswers.length?{fieldAnswers}:{}),...(surveyAnswers.length?{surveyAnswers}:{}),
      visitedPlace:d.get("visitedPlace")||undefined,
      device:d.get("device")||undefined,osVersion:d.get("osVersion")||undefined,
      rating:d.get("rating")?Number(d.get("rating")):undefined,bugFound:d.get("bugFound")==="yes"});
    closeModal();invalidatePrefix("myMissions:");invalidate("myMissionsSummary");toast("Evidence submitted for review");go("mymissions");
  });
  if(f.id==="topupForm"){e.preventDefault();submitTopup(f);return}
  if(f.id==="kycForm")return run(async()=>{
    const fd=new FormData(f);
    await api("/kyc/submit",{method:"POST",body:fd});
    invalidate("kyc","wallet");render();toast("KYC submitted for admin review");
  });
  if(f.id==="withdrawForm")return run(async()=>{
    const amt=Number(d.get("amount")),w=state.cache.wallet||{},minW=Number(w.minWithdrawal||100),bal=Number(w.withdrawableBalance||0);
    if(!Number.isInteger(amt)||amt<minW)throw new Error("Enter a whole rupee amount (minimum ₹"+num(minW)+").");
    if(amt>bal)throw new Error("You can withdraw up to ₹"+num(bal)+" right now.");
    if(!f.dataset.idem)f.dataset.idem=(crypto.randomUUID?crypto.randomUUID():"wd-"+Date.now()+"-"+Math.random().toString(36).slice(2));
    await post("/pulse/wallet/withdraw",{amount:amt,upiId:d.get("upi"),idempotencyKey:f.dataset.idem});
    delete f.dataset.idem;
    invalidate("me","wallet");state.walletTx=null;render();toast("Withdrawal requested. "+WITHDRAW_REFLECT_NOTE);
  });
  if(f.id==="campaignForm")return run(async()=>{
    const draft=e.submitter?.dataset?.mode==="draft";
    const type=d.get("type")||"Online";
    const fail=(msg,sel)=>{toast(msg,true);const el=sel?f.querySelector(sel):null;
      if(el){el.scrollIntoView({behavior:"smooth",block:"center"});el.classList.add("ev-error");
        setTimeout(()=>el.classList.remove("ev-error"),2600);el.focus({preventScroll:true})}
      const err=new Error(msg);err._shown=true;throw err};
    const txt=n=>String(d.get(n)||"").trim();
    if(txt("business").length<2)fail("Enter your business / organization name",'[name="business"]');
    if(txt("title").length<5)fail("Campaign title needs at least 5 characters",'[name="title"]');
    if(txt("title").length>140)fail("Campaign title is too long (140 characters max)",'[name="title"]');
    const slotsN=Number(d.get("slots")),rewardN=Number(d.get("reward"));
    if(!Number.isInteger(slotsN)||slotsN<1||slotsN>1000)fail("Contributors needed must be a whole number from 1 to 1,000",'[name="slots"]');
    if(!Number.isInteger(rewardN)||rewardN<10||rewardN>100000)fail("Reward per contributor must be a whole rupee amount from ₹10 to ₹1,00,000",'[name="reward"]');
    if(txt("desc").length<20)fail("Campaign instructions need at least 20 characters — say exactly what contributors must check and upload",'[name="desc"]');
    if(d.get("deadline")){const dl=new Date(d.get("deadline")+"T23:59:59");
      if(isNaN(dl)||dl<=new Date())fail("Deadline must be a future date",'[data-dpick] .cselect-btn,[name="deadline"]')}
    if(type==="Online"){
      if(!normalizePublicLink(txt("websiteUrl")))fail("Enter a valid website / task link, like example.com/product",'[name="websiteUrl"]');
      if(!txt("checkItems"))fail("Add at least one thing contributors must check (one per line)",'[name="checkItems"]');
    }
    if(type==="Field (On-site)"){
      if(txt("placeName").length<2)fail("Enter the shop / place name",'[name="placeName"]');
      if(txt("area").length<2)fail("Enter the area / city",'[name="area"]');
      if(!txt("checkItems"))fail("Add at least one thing contributors must check (one per line)",'[name="checkItems"]');
    }
    if(type==="App Testing"){
      if(txt("appName").length<2)fail("Enter the app name",'[name="appName"]');
      if(!normalizePublicLink(txt("appLink")))fail("Enter a valid app / store link, like play.google.com/store/apps/details?id=...",'[name="appLink"]');
      if(!txt("testSteps"))fail("Add the test steps, one per line",'[name="testSteps"]');
    }
    if(type==="Survey"){
      const cards=[...f.querySelectorAll("[data-sq-card]")];
      if(!cards.length)fail("Add at least one survey question","[data-sq-add]");
      for(let i=0;i<cards.length;i++){
        const q=cards[i].querySelector('input[name="surveyQuestion"]');
        if(!q||q.value.trim().length<3)fail(`Question ${i+1} needs a clear question`,"[data-sq-card]:nth-child("+(i+1)+") input[name=surveyQuestion]");
        const opts=[...cards[i].querySelectorAll('input[name="surveyOption"]')];
        const empty=opts.find(o=>!o.value.trim());
        if(empty)fail(`Question ${i+1} needs all 4 options filled`,null),empty.focus();
        if(new Set(opts.map(o=>o.value.trim().toLowerCase())).size!==opts.length)
          fail(`Question ${i+1} options must all be different`,null);
      }
    }
    const surveyQuestions=[...f.querySelectorAll("[data-sq-card]")].map(card=>({
      question:card.querySelector('input[name="surveyQuestion"]')?.value.trim()||"",
      options:[...card.querySelectorAll('input[name="surveyOption"]')].map(i=>i.value.trim())}));
    if(type==="Survey"&&surveyQuestions.length>surveyQuestionLimit())
      throw new Error(isProPlan()?"Survey campaigns support up to 50 questions.":"Free plan allows up to 3 survey questions. Upgrade to Business Pro for up to 50 questions.");
    const typeConfig=type==="Field (On-site)"?{placeName:d.get("placeName"),area:d.get("area"),checkItems:d.get("checkItems")}
      :type==="Survey"?{questions:surveyQuestions}
      :type==="App Testing"?{appName:d.get("appName"),appLink:normalizePublicLink(txt("appLink")),platform:d.get("platform"),testSteps:d.get("testSteps")}
      :{websiteUrl:normalizePublicLink(txt("websiteUrl")),checkItems:d.get("checkItems")};
    const coverFile=f.querySelector('input[name="coverImage"]')?.files?.[0];
    const coverUrl=coverFile?await uploadFile(coverFile,"/pulse/uploads?purpose=media"):undefined;
    const extras=[d.get("audience")?"Target audience: "+String(d.get("audience")).trim():""].filter(Boolean).join(". ");
    const r=await post("/pulse/campaigns",{title:d.get("title"),type,typeConfig,description:String(d.get("desc")||"")+(extras?"\n\n"+extras+".":""),category:d.get("category")||undefined,
      reward:Number(d.get("reward")),slots:Number(d.get("slots")||1),...(coverUrl?{coverUrl}:{}),location:d.get("location")||"Online",business:d.get("business")||undefined,
      ...(d.get("deadline")?{deadline:new Date(d.get("deadline")+"T23:59:59").toISOString()}:{}),
      ...(d.get("audience")?{audience:String(d.get("audience")).trim()}:{}),
      ...(d.get("minGritScore")?{minGritScore:Number(d.get("minGritScore"))}:{})});
    state.bizTab="dashboard";invalidate("campaigns","bizDash","bizSubs");go("business","business-dashboard");
    if(draft){toast("Campaign draft saved. Pay from Business to publish.");return}
    toast("Campaign created, complete payment to publish");
    if(r.campaignId||r.id)payCampaign(r.campaignId||r.id);
  });
  if(f.id==="peopleSearchForm")return run(async()=>{
    const q=String(d.get("q")||"").trim();
    const r=await api("/pulse/search?type=people&q="+encodeURIComponent(q));
    const users=dedupePeople(asList(r.users)).filter(u=>String(u.id)!==String(myId()));
    const box=$("#peopleResults");
    if(box)box.innerHTML=users.length?`<div class="msg-people">${users.map(u=>msgPersonRow({...u,avatar_url:u.avatar_url||u.profile_photo})).join("")}</div>`
      :`<p class="meta follow-empty">No members matched that search.</p>`;
  });
  if(f.id==="editCampaignForm")return run(async()=>{
    const coverFile=f.querySelector('input[name="coverImage"]')?.files?.[0];
    const coverUrl=coverFile?await uploadFile(coverFile,"/pulse/uploads?purpose=media"):undefined;
    await api(`/pulse/campaigns/${f.dataset.id}`,{method:"PATCH",body:JSON.stringify({
      title:d.get("title"),description:d.get("description"),location:d.get("location"),slots:Number(d.get("slots"))||undefined,...(coverUrl?{coverUrl}:{})})});
    closeModal();invalidate("campaigns");render();toast("Campaign updated");
  });
  if(f.id==="bizProfileForm")return run(async()=>{
    const rawWebsite=String(d.get("website")||"").trim();
    const website=rawWebsite?normalizePublicLink(rawWebsite):undefined;
    if(rawWebsite&&!website){toast("Website must be a valid link, like example.in",true);f.querySelector('[name="website"]')?.focus();return}
    const payload={brandName:d.get("name"),name:d.get("name"),category:d.get("category")||undefined,website,
      city:d.get("city")||undefined,gstin:d.get("gstin")||undefined,description:d.get("description")||""};
    try{await api("/pulse/business/profile",{method:"PATCH",body:JSON.stringify(payload)})}
    catch(err){await post("/pulse/business/profile",payload)}
    invalidate("bizProfile");render();toast("Business profile saved");
  });
  if(f.id==="teamForm")return run(async()=>{
    const r=await post("/pulse/business/team",{email:d.get("email"),role:d.get("role")});
    invalidate("bizTeam");render();toast(r?.message||"Invite sent");
  });
  if(f.id==="profileForm")return run(async()=>{
    const savedProfile=await api("/pulse/me/profile",{method:"PUT",body:JSON.stringify({firstName:d.get("firstName"),lastName:d.get("lastName"),city:d.get("city"),bio:d.get("bio")})});
    if(state.me){state.me.city=savedProfile?.city||null;if(state.me.user)state.me.user.city=savedProfile?.city||null}
    invalidate("me","meFull");invalidatePrefix("leaderboard:city");invalidatePrefix("communities:");render();toast("Profile saved");
  });
  if(f.id==="prefsForm")return run(async()=>{
    const saved=await api("/pulse/me/settings",{method:"PUT",body:JSON.stringify({
      notifications:{missions:!!d.get("notifyMissions"),communities:!!d.get("notifyCommunities"),
        messages:!!d.get("notifyMessages"),account:!!d.get("notifyAccount")},
      language:d.get("language")||"en",appearance:"light",theme:"light",
      privacy:{profileVisibility:d.get("publicProfile")?"public":"private",
        showCity:!!d.get("showCity"),showGritScore:!!d.get("showGritScore"),showOnlineStatus:!!d.get("showOnlineStatus"),showReadReceipts:!!d.get("showReadReceipts")},
      payments:{upiId:String(d.get("upiId")||"").trim()||null}})});
    state.cache.settings=saved;invalidate("me","wallet");state.walletTx=null;render();toast("Preferences saved");
  });
  if(f.id==="adminUserForm")return run(async()=>{
    await api(`/pulse/admin/users/${f.dataset.id}`,{method:"PATCH",body:JSON.stringify({role:d.get("role"),suspended:d.get("status")==="SUSPENDED"})});
    closeModal();invalidate("admin:users");render();toast("User updated");
  });
  if(f.dataset.msgTo)return run(async()=>{
    if(!requireAuth())return false;
    const body=String(d.get("body")||"").trim();
    if(!body&&!state.msgAttach){toast("Write a message or attach a file");return false}
    await post("/pulse/messages",{recipientId:f.dataset.msgTo,body,attachment:state.msgAttach||undefined,replyToId:state.msgReply?.id||undefined});
    state.msgReply=null;state.msgAttach=null;state.msgDraft="";
    invalidate("messages","thread:"+f.dataset.msgTo);
    state.thread=f.dataset.msgTo;state.view="messages";render();toast("Message sent");
  });
});

/* ---------- Search: real results ---------- */
function viewSearch(){
  const r=state.search||{q:"",users:[],communities:[],missions:[],posts:[]};
  if(state.searchLoading)return `${head("Search","Searching for \""+esc(r.q)+"\"","People, hubs, missions and posts from the real platform.")}${loadingState("Searching PULSE","rows")}`;
  if(state.searchError)return `${head("Search","Results for "+esc(r.q),"")}${emptyState("Search failed",state.searchError,`<button class="btn soft" data-search-retry>Try again</button>`)}`;
  const total=dedupePeople(r.users).length+dedupeBy(r.communities,c=>c.slug||c.id).length+availableMissions(r.missions).length+dedupeBy(r.posts,p=>p.id).length;
  const tab=state.tabs.search;
  const users=dedupePeople(r.users).filter(u=>!myId()||String(u.id)!==String(myId())).map(u=>userRow({...u,avatar_url:u.avatar_url||u.profile_photo})).join("");
  const comms=dedupeBy(r.communities,c=>c.slug||c.id).map(c=>communityRow(normCommunity(c))).join("");
  const miss=availableMissions(r.missions).map(missionCard).join("");
  const posts=r.posts.map(p=>`<div class="row-card"><div class="grow"><h3>${esc(p.title)}</h3><p class="meta">h/${esc(String(p.community||"").replace(/^[rh]\//,""))} - ${timeAgo(p.created_at)}</p></div>
    <button class="btn soft small" data-open-post="${p.id}">Open</button></div>`).join("");
  const empty=emptyState("No results for \""+esc(r.q)+"\"","Check the spelling, try a shorter word, or search a city, skill or hub name.");
  const body=tab==="people"?(users||empty):tab==="communities"?(comms||empty):tab==="missions"?(miss||empty)
    :tab==="posts"?(posts||empty):(users+comms+miss+posts||empty);
  return `${head("Search","Results for \""+esc(r.q)+"\"",plural(total,"result")+" across people, hubs, missions and posts.")}
  ${tabsHtml("search",[["foryou","For you"],["posts","Posts"],["people","People"],["communities","h/Hubs"],["missions","Missions"]])}
  <div class="list">${body}</div>`;
}
let searchTimer=null,commTimer=null,searchSeq=0;
async function runSearch(q,tab=state.tabs.search){
  const seq=++searchSeq;
  const type=tab==="foryou"?"all":tab;
  state.search={...(state.search||{users:[],communities:[],missions:[],posts:[]}),q};
  state.searchLoading=true;state.searchError=null;state.view="search";render();
  try{
    const r=await api("/pulse/search?type="+type+"&q="+encodeURIComponent(q));
    if(seq!==searchSeq)return;
    const prev=state.search?.q===q?state.search:{users:[],communities:[],missions:[],posts:[]};
    state.search={q,
      users:type==="all"||type==="people"?asList(r.users||r.people):prev.users,
      communities:type==="all"||type==="communities"?asList(r.communities):prev.communities,
      missions:type==="all"||type==="missions"?asList(r.missions):prev.missions,
      posts:type==="all"||type==="posts"?asList(r.posts):prev.posts};
    state.search.users=dedupePeople(state.search.users);
    state.search.communities=dedupeBy(state.search.communities,c=>c.slug||c.id);
    state.search.posts=dedupeBy(state.search.posts,p=>p.id);
    state.searchLoading=false;state.view="search";render();
  }catch(err){if(seq!==searchSeq)return;state.searchLoading=false;state.searchError=err.message;state.view="search";render();toast("Search failed: "+err.message,true)}
}

/* ---------- Live search: results while typing ---------- */
function exploreSearchBody(tab){
  const r=state.exploreSearch;
  if(!r||r.q!==state.exploreQuery.trim())return loadingState("Searching","rows");
  const users=dedupePeople(r.users).filter(u=>!myId()||String(u.id)!==String(myId())).map(u=>userRow({...u,avatar_url:u.avatar_url||u.avatar})).join("");
  const comms=r.communities.map(c=>communityRow(normCommunity(c))).join("");
  const miss=availableMissions(r.missions).map(missionCard).join("");
  const posts=r.posts.map(postRow).join("");
  const empty=emptyState("No results","Nothing matched \""+esc(r.q)+"\" yet. Try another name or keyword.");
  const sec=(t,html)=>html?`<h3 class="section-title">${t}</h3><div class="list">${html}</div>`:"";
  if(tab==="people")return users?`<div class="list">${users}</div>`:empty;
  if(tab==="communities")return comms?`<div class="list">${comms}</div>`:empty;
  if(tab==="missions")return miss?`<div class="list">${miss}</div>`:empty;
  if(tab==="posts")return posts?`<div class="list">${posts}</div>`:empty;
  return sec("People",users)+sec("Hubs",comms)+sec("Missions",miss)+sec("Posts",posts)||empty;
}
function postRow(p){return `<div class="row-card"><div class="grow"><h3>${esc(p.title)}</h3><p class="meta">h/${esc(String(p.community||"").replace(/^[rh]\//,""))} - ${timeAgo(p.created_at)}</p></div><button class="btn soft small" data-open-post="${p.id}">Open</button></div>`}
const liveSeqById={};const liveTimers={};
function liveDrop(input){
  const wrap=input.closest(".searchbox");if(!wrap)return null;
  wrap.classList.add("search-wrap");
  let drop=wrap.querySelector(".live-drop");
  if(!drop){drop=document.createElement("div");drop.className="live-drop";drop.hidden=true;drop.setAttribute("role","listbox");wrap.appendChild(drop)}
  return drop;
}
function closeLiveDrops(except){document.querySelectorAll(".live-drop").forEach(d=>{if(d!==except)d.hidden=true})}
function liveItem(attr,id,iconName,title,sub){
  return `<button type="button" class="live-item" role="option" ${attr}="${esc(id)}"><span class="live-ico">${icon(iconName)}</span><span class="grow"><strong>${esc(title)}</strong><small>${esc(sub||"")}</small></span></button>`;
}
function liveDropHtml(r,q){
  const g=(t,items)=>items?`<div class="live-group">${t}</div>${items}`:"";
  const html=
    g("People",dedupePeople(r.users).slice(0,4).map(u=>liveItem("data-user",u.id,"user",u.name||"Member",u.city||"New contributor")).join(""))+
    g("Hubs",r.communities.slice(0,4).map(c=>liveItem("data-community",c.slug,"users",c.title||c.name,"h/"+String(c.slug||"").replace(/^[rh]\//,"")+" · "+membersLabel(c))).join(""))+
    g("Missions",r.missions.slice(0,4).map(m=>liveItem("data-mission",m.id,"briefcase",m.title,(m.business||"Mission")+" · "+rs(m.reward||0))).join(""))+
    g("Posts",r.posts.slice(0,4).map(p=>liveItem("data-open-post",p.id,"comment",p.title,"h/"+String(p.community||"").replace(/^[rh]\//,""))).join(""));
  return html||`<div class="live-empty">No results for "${esc(q)}" yet.</div>`;
}
async function fetchLive(q){
  const r=await api("/pulse/search?type=all&limit=8&q="+encodeURIComponent(q));
  return {q,users:asList(r.users||r.people),communities:asList(r.communities),missions:asList(r.missions),posts:asList(r.posts)};
}
function liveSearch(input,isExplore){
  const q=input.value.trim(),drop=liveDrop(input),seq=(liveSeqById[input.id]=(liveSeqById[input.id]||0)+1);
  clearTimeout(liveTimers[input.id]);
  if(q.length<2){
    if(drop){drop.hidden=q.length===0;drop.innerHTML=q?`<div class="live-empty">Type at least 2 characters.</div>`:""}
    if(isExplore){state.exploreQuery=input.value;state.exploreSearch=null;
      if(state.view==="explore"&&document.getElementById("exploreResults")){render();
        const el=$("#exploreSearch");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}}}
    return;
  }
  if(drop){drop.hidden=false;drop.innerHTML=`<div class="live-empty live-loading">${pulseLoader("Searching","pl-small")}</div>`}
  if(isExplore){state.exploreQuery=input.value;
    const box=document.getElementById("exploreResults");if(box)box.innerHTML=loadingState("Searching","rows")}
  liveTimers[input.id]=setTimeout(async()=>{
    try{
      const r=await fetchLive(q);
      if(seq!==liveSeqById[input.id]||input.value.trim()!==q)return;
      state.liveMissions=r.missions;
      if(drop&&document.body.contains(drop)){drop.hidden=false;drop.innerHTML=liveDropHtml(r,q)}
      if(isExplore){state.exploreSearch=r;
        const box=document.getElementById("exploreResults");
        if(box&&state.view==="explore")box.innerHTML=exploreSearchBody(state.tabs.explore)}
    }catch(err){
      if(seq!==liveSeqById[input.id])return;
      if(drop){drop.hidden=false;drop.innerHTML=`<div class="live-empty">Search failed. Try again.</div>`}
      if(isExplore){const box=document.getElementById("exploreResults");
        if(box)box.innerHTML=emptyState("Search failed","Please try again in a moment.")}
    }
  },250);
}
document.addEventListener("click",e=>{
  if(e.target.closest(".live-item")){closeLiveDrops();return}
  if(!e.target.closest(".search-wrap"))closeLiveDrops();
});
document.addEventListener("keydown",e=>{
  const input=e.target.closest?.("#globalSearch,#exploreSearch");if(!input)return;
  const drop=liveDrop(input),items=drop&&!drop.hidden?[...drop.querySelectorAll(".live-item")]:[];
  if(e.key==="Escape"){closeLiveDrops();input.blur();return}
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    if(!items.length)return;e.preventDefault();
    const i=items.findIndex(x=>x.classList.contains("active"));
    const n=e.key==="ArrowDown"?Math.min(items.length-1,i+1):Math.max(0,i-1);
    items.forEach(x=>x.classList.remove("active"));items[n<0?0:n].classList.add("active");
    items[n<0?0:n].scrollIntoView({block:"nearest"});return;
  }
  if(e.key==="Enter"){
    e.preventDefault();
    const active=items.find(x=>x.classList.contains("active"));
    if(active){closeLiveDrops();active.click();return}
    const q=input.value.trim();if(q.length<2)return;
    closeLiveDrops();
    if(input.id==="globalSearch")runSearch(q,"foryou");
  }
});
let msgSearchTimer;
document.addEventListener("change",e=>{
  const box=e.target.closest?.("[data-approve-box]");
  if(box){syncApproveButtons(box.parentElement||document);return}
  if(e.target.name==="type"&&e.target.closest("#campaignForm")){syncCampaignType(e.target.form);return}
});
document.addEventListener("input",e=>{
  if(e.target.closest?.(".msg-composer textarea")){state.msgDraft=e.target.value;return}
  if(e.target.name==="pollOption"){syncPollBuilder();return}
  if(e.target.closest&&e.target.closest("#campaignForm")){syncCampaignBudget(e.target.form);return}
  if(e.target.name==="mediaFiles"){const el=document.getElementById("uploadCount");
    if(el)el.textContent=e.target.files.length?e.target.files.length+" file"+(e.target.files.length>1?"s":"")+" selected":"";return}
  if(e.target.id==="msgSearch"){const v=e.target.value;clearTimeout(msgSearchTimer);
    msgSearchTimer=setTimeout(()=>{state.msgQuery=v;render();
      const el=$("#msgSearch");if(el){el.focus();el.setSelectionRange(v.length,v.length)}},250);return}
  if(e.target.id==="commSearch"){const v=e.target.value;clearTimeout(commTimer);
    commTimer=setTimeout(()=>{state.commQuery=v;render();
      const el=$("#commSearch");if(el){el.focus();el.setSelectionRange(v.length,v.length)}},350);return}
  if(e.target.id==="exploreSearch"){liveSearch(e.target,true);return}
  if(e.target.id!=="globalSearch")return;
  liveSearch(e.target,false);
});

document.addEventListener("keydown",e=>{
  const ta=e.target.closest?.(".msg-composer textarea");if(!ta)return;
  if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();ta.form?.requestSubmit()}
});


/* Desktop right-click + mobile long-press on a bubble: custom menu at cursor. */
document.addEventListener("contextmenu",e=>{
  const b=e.target.closest?.("[data-msg-bubble]");if(!b)return;
  e.preventDefault();openMsgMenu(b.dataset.msgBubble,e.clientX,e.clientY);
});
let msgPressTimer=null,msgPressAt=null;
document.addEventListener("pointerdown",e=>{
  const b=e.target.closest?.("[data-msg-bubble]");
  if(!b||e.pointerType==="mouse")return;
  msgPressAt={x:e.clientX,y:e.clientY};
  clearTimeout(msgPressTimer);
  msgPressTimer=setTimeout(()=>{openMsgMenu(b.dataset.msgBubble,msgPressAt.x,msgPressAt.y);
    if(navigator.vibrate)navigator.vibrate(12)},500);
});
["pointerup","pointercancel"].forEach(ev=>document.addEventListener(ev,()=>clearTimeout(msgPressTimer)));
document.addEventListener("pointermove",e=>{
  if(msgPressAt&&Math.hypot(e.clientX-msgPressAt.x,e.clientY-msgPressAt.y)>12)clearTimeout(msgPressTimer);
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMsgMenu()});

/* ---------- Init: referral + deep link applied before first paint ---------- */
captureReferral();
if(!applyHash())render();
document.addEventListener("keydown",e=>{
  const w=popOwner(e.target);if(!w||!w.hasAttribute("data-cselect"))return;
  const menu=popEl(w,".cselect-menu"),btn=w.querySelector("[data-cselect-btn]");
  const opts=[...menu.querySelectorAll(".cselect-opt")];
  if(e.key==="Escape"){closeCSelects();btn?.focus();return}
  if(e.key==="Tab"){closeCSelects();return}
  if((e.key==="ArrowDown"||e.key==="ArrowUp")&&menu.hidden){e.preventDefault();btn.click();return}
  if(!opts.length||menu.hidden)return;
  const i=opts.indexOf(document.activeElement);
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();
    const n=e.key==="ArrowDown"?Math.min(opts.length-1,i+1):Math.max(0,i-1);opts[n<0?0:n].focus()}
  else if(e.key==="Home"){e.preventDefault();opts[0].focus()}
  else if(e.key==="End"){e.preventDefault();opts[opts.length-1].focus()}
  else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    const hit=opts.find(o=>(o.dataset.cselectText||"").toLowerCase().startsWith(e.key.toLowerCase()));
    if(hit)hit.focus()}
});
document.addEventListener("keydown",e=>{
  const w=popOwner(e.target);if(!w||!w.hasAttribute("data-dpick"))return;
  const pop=popEl(w,".dpick-pop"),btn=w.querySelector("[data-date-btn]");
  if(e.key==="Escape"){closeDatePicks();btn?.focus();return}
  if(e.key==="Tab"){closeDatePicks();return}
  if(pop.hidden&&(e.key==="ArrowDown"||e.key==="Enter"||e.key===" ")){e.preventDefault();btn.click();return}
  const days=[...pop.querySelectorAll(".dpick-day:not(:disabled)")];
  const i=days.indexOf(document.activeElement);if(i<0)return;
  const step={ArrowRight:1,ArrowLeft:-1,ArrowDown:7,ArrowUp:-7}[e.key];
  if(step!==undefined){e.preventDefault();const n=Math.min(days.length-1,Math.max(0,i+step));days[n].focus()}
  else if(e.key==="Home"){e.preventDefault();days[0].focus()}
  else if(e.key==="End"){e.preventDefault();days[days.length-1].focus()}
});
startUnreadPoll();bootstrap().then(()=>{pollUnread();const q=new URLSearchParams(location.search);
 const invite=q.get("team_invite")||(()=>{try{return sessionStorage.getItem("pulse_team_invite")}catch(e){return null}})();
 if(invite)openTeamInvite(invite);
 else if(q.get("login")==="1"&&!signedIn())authModal("login");
 if(q.get("google_error"))toast("Google sign-in failed. Please try again.");
});
document.addEventListener("keydown",e=>{
  if(e.key!=="Escape")return;
  if(document.querySelector(".pulse-confirm-back"))return;
  if(document.querySelector("[data-cselect].open,[data-dpick].open"))return;
  if(document.querySelector("#modalRoot .modal-back"))closeModal();
});
document.addEventListener("keydown",e=>{
  if(!document.querySelector(".modal-evidence"))return;
  if(e.key==="Escape")closeModal();
  else if(e.key==="ArrowRight"&&evLightbox.idx<evLightbox.urls.length-1)openEvidencePreview(evLightbox.urls,evLightbox.idx+1);
  else if(e.key==="ArrowLeft"&&evLightbox.idx>0)openEvidencePreview(evLightbox.urls,evLightbox.idx-1);
});
