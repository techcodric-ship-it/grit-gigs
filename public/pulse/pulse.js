"use strict";
/* Grit&Gigs PULSE frontend. Real API only: every write goes to the server
   first and the UI updates only on success. Signed-out shows real public
   data from bootstrap/explore, or an honest empty state with a login CTA. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const P={home:'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',compass:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5-5 2 2-5z',plus:'M12 5v14M5 12h14',wallet:'M3 7a2 2 0 0 1 2-2h13v3M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Zm13 7h.01',
users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',help:'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',briefcase:'M3 8h18v11H3zM9 8V5h6v3M3 13h18',shield:'M12 3l8 3v6c0 4.5-3.4 7.7-8 9-4.6-1.3-8-4.5-8-9V6zM9 12l2 2 4-4',message:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',bell:'M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 21a2 2 0 0 0 3.4 0',search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.3-4.3',heart:'M19.8 5.1a5 5 0 0 0-7.1 0L12 5.8l-.7-.7a5 5 0 1 0-7.1 7.1l7.8 7.8 7.8-7.8a5 5 0 0 0 0-7.1Z',comment:'M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z',share:'M22 2 11 13M22 2l-7 20-4-9-9-4z',bookmark:'M6 3h12v18l-6-4-6 4z',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',flame:'M12 22c4 0 7-2.7 7-6.5 0-3-2-5.5-3.5-7C14 6.8 13 5 13 2c-3 2-5 5-5 8-1-.5-1.8-1.4-2.3-2.8C4.6 8.8 5 10 5 13c0 5 3 9 7 9Z',clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5l3 2',chart:'M4 20V10M10 20V4M16 20v-8M22 20H2',check:'m4 12 5 5L20 6',x:'M18 6 6 18M6 6l12 12',grid:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',user:'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-3a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5.4 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z',trophy:'M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0zM7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1',pin:'M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',camera:'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',send:'M22 2 11 13M22 2l-7 20-4-9-9-4z',more:'M5 12h.01M12 12h.01M19 12h.01',flag:'M5 21V4m0 1h12l-2.5 4L17 13H5',edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',trash:'M3 6h18M8 6V4h8v2m1 0-1 14H8L7 6',download:'M12 3v12m0 0 4-4m-4 4-4-4M4 21h16',back:'m15 6-6 6 6 6',zap:'M13 2 4 14h6l-1 8 9-12h-6z',video:'M3 7h13v10H3zM16 10l5-3v10l-5-3',poll:'M5 20V10M12 20V4M19 20v-7',thumb:'M7 21V10M7 10l4-7c1.5 0 2.5 1 2.3 2.5L12.5 10H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 20H7z'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]||P.home}"/></svg>`;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=v=>Number(v||0).toLocaleString("en-IN");
const rs=v=>"\u20B9"+num(v);
function fmtDate(x){if(!x)return"";const d=new Date(x);return isNaN(d)?String(x):d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}
function timeAgo(x){if(!x)return"";const s=(Date.now()-new Date(x))/1e3;if(isNaN(s))return String(x);if(s<60)return"now";if(s<3600)return Math.floor(s/60)+"m";if(s<86400)return Math.floor(s/3600)+"h";if(s<604800)return Math.floor(s/86400)+"d";return fmtDate(x)}

/* ---------- API (existing auth token handling, reused) ---------- */
const pulseToken=()=>localStorage.getItem("se_token");
const signedIn=()=>!!pulseToken();
async function api(path,opts={},retried=false){
  const isForm=typeof FormData!=="undefined"&&opts.body instanceof FormData;
  const r=await fetch("/api"+path,{...opts,headers:{...(isForm?{}:{"Content-Type":"application/json"}),...(pulseToken()?{Authorization:"Bearer "+pulseToken()}:{}),...(opts.headers||{})}});
  if(opts.raw){if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.message||"Request failed ("+r.status+")")}return r}
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&!retried&&localStorage.getItem("se_refresh")){
    try{const rr=await fetch("/api/auth/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({refreshToken:localStorage.getItem("se_refresh")})});
      const rd=await rr.json();const nt=rd.data?.accessToken||rd.accessToken;
      if(nt){localStorage.setItem("se_token",nt);if(rd.data?.refreshToken)localStorage.setItem("se_refresh",rd.data.refreshToken);return api(path,opts,true)}}catch(e){}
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
async function downloadCsv(path,filename){
  const r=await api(path,{raw:true});const blob=await r.blob();
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

/* ---------- State: server data only, nothing invented ---------- */
const state={view:"home",sort:"hot",community:null,query:"",
  communities:[],posts:[],missions:[],explore:null,leaderboard:[],
  me:null,joined:[],unread:{notifications:0,messages:0},
  feed:{hasMore:false,nextCursor:null,offset:0,loading:false,loaded:false,error:null},
  comments:{},openComments:{},savedPosts:null,profileUser:null,thread:null,
  missionFilter:{q:"",category:"",minReward:"",sort:""},missionsLoaded:false,
  bizTab:"campaigns",adminTab:"submissions",cache:{},cacheErr:{},loading:{}};
const GRADS=["grad-a","grad-b","grad-c","grad-d","grad-e"];
const gradFor=s=>GRADS[[...String(s||"p")].reduce((a,c)=>a+c.charCodeAt(0),0)%GRADS.length];
const commOf=p=>state.communities.find(c=>c.slug===p.community||c.id===p.community_id||c.id===p.community)||null;
const myId=()=>state.me?.user?.id||state.me?.id||null;
const isMine=p=>myId()&&String(p.author_id||p.user_id||p.authorId||"")===String(myId());
function authorName(p){return p.author_name||p.author||p.user_name||(p.user&&p.user.name)||"Member"}
function avatar(name,url,cls=""){
  if(url)return `<span class="avatar ${cls}"><img src="${esc(url)}" alt="" loading="lazy"></span>`;
  return `<span class="avatar ${gradFor(name)} ${cls}">${esc(String(name||"P").trim()[0]?.toUpperCase()||"P")}</span>`;
}
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("show");clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove("show"),3200)}
function head(eyebrow,title,sub){return `<div class="page-head"><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`}
function emptyState(title,sub,cta=""){return `<div class="card empty">${icon("compass")}<h3>${esc(title)}</h3><p>${esc(sub)}</p>${cta}</div>`}
function loadingState(label){return `<div class="card empty">${icon("clock")}<h3>Loading</h3><p>${esc(label)}</p></div>`}
function needLogin(title){return `${head(title,"Sign in to continue","Your real PULSE data lives behind your Grit&Gigs account.")}<div class="card"><h3>Welcome to Grit&Gigs PULSE</h3><p style="color:var(--muted)">Log in or create a free account to earn from missions, message people and build your GritScore.</p><button class="btn" data-auth="login">Log in</button> <button class="btn soft" data-auth="signup">Create account</button></div>`}
function requireAuth(){if(signedIn())return true;authModal("login");toast("Log in to continue");return false}
async function busy(btn,fn){if(btn){btn.disabled=true}try{return await fn()}finally{if(btn)btn.disabled=false}}
/* Cached loader: fetch once per key until invalidated; errors shown honestly. */
function load(key,path,force=false){
  if(state.loading[key])return;
  if(state.cache[key]!==undefined&&!force)return;
  state.loading[key]=true;
  api(path).then(d=>{state.cache[key]=d;delete state.cacheErr[key];if(key==="me"&&d)state.me=d;if(key==="leaderboard")state.leaderboard=asList(d)})
    .catch(e=>{state.cacheErr[key]=e.message;if(state.cache[key]===undefined)state.cache[key]=null})
    .finally(()=>{state.loading[key]=false;render()});
}
function invalidate(...keys){keys.forEach(k=>{delete state.cache[k];delete state.cacheErr[k]})}
function cacheView(key,label){
  if(state.cache[key]===undefined)return loadingState(label);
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
    return `<button data-poll-vote="${p.id}:${i}" class="${mine===i?"voted":""}" aria-pressed="${mine===i}"><i style="transform:scaleX(${mine===null||mine===undefined?0:pct/100})"></i><span>${esc(label)}${mine===i?" (your vote)":""}<b>${mine===null||mine===undefined?"":pct+"% · "+num(v)}</b></span></button>`;
  }).join("")}<p class="meta">${num(total)} votes</p></div>`;
}
function mediaHtml(p){
  const media=p.media||p.media_urls||(p.media_url?[p.media_url]:[]);
  const list=(Array.isArray(media)?media:[media]).map(m=>typeof m==="string"?{url:m}:m).filter(m=>m&&m.url);
  if(!list.length)return"";
  return list.map(m=>{
    const isVideo=m.type==="video"||/\.(mp4|webm|mov)(\?|$)/i.test(m.url);
    return isVideo?`<div class="media-real"><video src="${esc(m.url)}" controls preload="metadata" playsinline></video></div>`
      :`<div class="media-real" data-media="${p.id}"><img src="${esc(m.url)}" alt="Post image" loading="lazy"><div class="heart-pop">${icon("heart")}</div></div>`;
  }).join("");
}
function commentRow(c){
  const name=c.author_name||c.author||c.user_name||"Member";
  const uid=c.author_id||c.user_id;
  return `<div class="comment-row">${avatar(name,c.author_avatar||c.avatar_url,"sm")}<p><strong>${uid?`<button class="namelink" data-user="${uid}">${esc(name)}</button>`:esc(name)}</strong> ${esc(c.content||c.body||c.text||"")}<span class="meta"> · ${timeAgo(c.created_at)}</span></p></div>`;
}
function postCard(p){
  const c=commOf(p);
  const cname=c?c.name:(p.community?"r/"+String(p.community).replace(/^r\//,""):"PULSE");
  const cslug=c?c.slug:p.community;
  const liked=!!(p.liked_by_me??p.likedByMe),saved=!!(p.saved_by_me??p.savedByMe??p.is_saved);
  const vote=p.my_vote||0,author=authorName(p),aid=p.author_id||p.user_id||p.authorId;
  const open=!!state.openComments[p.id],comments=state.comments[p.id];
  const joined=cslug&&state.joined.includes(cslug);
  return `<article class="post" data-post="${p.id}">
  <div class="post-head">${avatar(c?c.title:author,c?.avatar_url||p.author_avatar)}
   <div class="who"><div class="community-line">${cslug?`<button data-community="${esc(cslug)}">${esc(cname)}</button>`:`<span>${esc(cname)}</span>`}<span class="flair">${esc(p.kind==="QUESTION"?"Question":(p.flair||"Post"))}</span></div>
   <div class="meta">${aid?`<button class="namelink" data-user="${aid}">u/${esc(author)}</button>`:"u/"+esc(author)}${p.author_verified||p.verified?` <span class="verified" title="Verified">${icon("check")}</span>`:""} · ${timeAgo(p.created_at)}${p.edited_at?" · edited":""}</div></div>
   ${cslug&&signedIn()?`<button class="btn ${joined?"soft":""} small" data-join="${esc(cslug)}">${joined?"Joined":"Join"}</button>`:""}
   <div class="menu-wrap"><button class="iconbtn" data-menu="${p.id}" aria-label="Post options" aria-haspopup="true">${icon("more")}</button>
   <div class="menu" id="menu-${p.id}" hidden>
     ${isMine(p)?`<button data-edit-post="${p.id}">${icon("edit")} Edit post</button><button data-delete-post="${p.id}">${icon("trash")} Delete post</button>`:""}
     ${aid&&!isMine(p)?`<button data-user="${aid}">${icon("user")} View author</button><button data-follow="${aid}">${icon("users")} ${p.following_author?"Following author":"Follow author"}</button>`:""}
     <button data-save="${p.id}">${icon("bookmark")} ${saved?"Remove from saved":"Save post"}</button>
     ${!isMine(p)?`<button data-report="post:${p.id}">${icon("flag")} Report post</button>`:""}
   </div></div></div>
  <div class="post-body"><h2>${esc(p.title)}</h2>${p.body?`<p>${esc(p.body)}</p>`:""}${pollHtml(p)}</div>
  ${mediaHtml(p)}
  <div class="post-actions">
   <button class="act ${liked?"liked":""}" data-like="${p.id}" aria-label="Like">${icon("thumb")}<span>${num(p.likes??p.like_count??0)}</span></button>
   <button class="act" data-toggle-comments="${p.id}" aria-label="Comments">${icon("comment")}<span>${num(p.comment_count??p.comments_count??0)}</span></button>
   <button class="act" data-share="${p.id}">${icon("share")}<span>Share</span></button>
   <button class="act ${saved?"saved":""}" data-save="${p.id}">${icon("bookmark")}<span>Save</span></button>
   <span class="vote"><button class="up ${vote===1?"on":""}" data-vote="${p.id}:1" aria-label="Upvote">${icon("up")}</button><strong>${num(p.votes??p.vote_count??0)}</strong><button class="down ${vote===-1?"on":""}" data-vote="${p.id}:-1" aria-label="Downvote">${icon("down")}</button></span>
   <span class="spacer"></span></div>
  <button class="comments-link" data-toggle-comments="${p.id}">${open?"Hide comments":"View all "+num(p.comment_count??p.comments_count??0)+" comments"}</button>
  ${open?`<div class="comment-list">${comments===undefined?`<p class="meta pad-x">Loading comments...</p>`:comments===null?`<p class="meta pad-x">Comments could not load. <button class="linkbtn" data-reload-comments="${p.id}">Retry</button></p>`:comments.length?comments.map(commentRow).join(""):`<p class="meta pad-x">No comments yet. Start the conversation.</p>`}</div>`:""}
  <form class="comment-form" data-comment-form="${p.id}">${avatar(state.me?.user?.first_name||"You",state.me?.user?.avatar_url,"sm")}<input name="text" placeholder="Add a comment..." aria-label="Add a comment" required maxlength="500"><button class="linkbtn">Post</button></form>
 </article>`;
}
function findPost(id){return state.posts.find(p=>String(p.id)===String(id))||asList(state.savedPosts).find(p=>String(p.id)===String(id))||asList(state.explore?.posts).find(p=>String(p.id)===String(id))||null}
async function fetchComments(id){
  try{const d=await api(`/pulse/posts/${id}/comments`);state.comments[id]=asList(d)}
  catch(e){state.comments[id]=null;toast(e.message)}
  render();
}
function stories(){
  const users=asList(state.explore?.users||state.explore?.stories||state.explore?.suggested_users);
  const people=users.length?users:state.leaderboard;
  if(!people.length&&!state.communities.length)return"";
  const items=people.slice(0,10).map(u=>{
    const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
    return `<button class="story" data-user="${u.id}"><span class="ring">${avatar(name,u.avatar_url)}</span><span class="story-name">${esc(String(name).split(" ")[0])}</span></button>`;
  }).join("");
  const comms=state.communities.slice(0,6).map(c=>`<button class="story" data-community="${esc(c.slug)}"><span class="ring">${avatar(c.title,c.avatar_url)}</span><span class="story-name">${esc(c.title)}</span></button>`).join("");
  return `<div class="stories">${items}${comms}</div>`;
}
function sortbar(){return `<div class="sortbar feed-tabs">${[["hot","For You",""],["following","Following",""],["communities","Communities",""],["top","Trending","flame"]].map(x=>x[0]==="communities"
 ?`<button data-go="communities">${x[1]}</button>`
 :`<button class="${state.sort===x[0]?"active":""}" data-sort="${x[0]}">${x[2]?icon(x[2]):""}${x[1]}</button>`).join("")}</div>`}
function heroHtml(){
 return `<section class="hero"><div class="hero-copy"><h1>Know more.<br>Do more.<br><span>Earn more.</span></h1>
 <p>Join communities, discover useful information and earn through real-world missions.</p>
 <div class="hero-btns"><button class="btn" data-go="earn">Explore Missions <span aria-hidden="true">&rarr;</span></button>
 <button class="btn hero-ghost" data-go="communities">Join Communities</button></div>
 <div class="hero-dots" aria-hidden="true"><i class="on"></i><i></i><i></i></div></div>
 <div class="hero-art"><span class="float-chip fc1">${icon("users")}</span><span class="float-chip fc2">${icon("message")}</span><span class="float-chip fc3">${icon("briefcase")}</span>
 <img src="/pulse/mascot.png" alt="" class="hero-mascot"></div></section>`;
}
function composerHtml(){
 const u=state.me?.user||state.me||{};
 const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"You";
 const act=signedIn()?'data-go="create"':'data-auth="login"';
 return `<section class="composer"><div class="composer-top">${avatar(name,u.avatar_url||u.profile_photo||u.avatar)}
 <button class="composer-input" ${act}>What's happening in your community?</button></div>
 <div class="composer-actions">
  <button ${act}>${icon("camera")} Photo</button><button ${act}>${icon("video")} Video</button>
  <button ${act}>${icon("poll")} Poll</button><button ${signedIn()?'data-go="ask"':'data-auth="login"'}>${icon("help")} Question</button>
  <span class="spacer"></span><button class="btn composer-post" ${act}>Post</button></div></section>`;
}
function mobileHomeHtml(){
 const comms=state.communities.slice(0,3),miss=state.missions.slice(0,3);
 return `<nav class="shortcuts" aria-label="Shortcuts">
  ${[["communities","Communities","users"],["earn","Earn","zap"],["wallet","Wallet","wallet"],["gritscore","GritScore","chart"]].map(x=>`<button data-go="${x[0]}">${icon(x[2])}<span>${x[1]}</span></button>`).join("")}</nav>
 ${comms.length?`<section class="mobile-sec"><div class="sec-head"><h2>Trending Communities</h2><button class="linkbtn" data-go="communities">See All</button></div>
  <div class="trend-row">${comms.map(c=>`<button class="trend-card" data-community="${esc(c.slug)}"><span class="trend-art">${avatar(c.title,c.avatar_url,"lg")}</span><strong>${esc(c.title)}</strong><span>${icon("users")} ${num(c.members??c.member_count)} members</span></button>`).join("")}</div></section>`:""}
 ${miss.length?`<section class="mobile-sec"><div class="sec-head"><h2>Active Missions</h2><button class="linkbtn" data-go="earn">See All</button></div>
  ${miss.map(m=>`<button class="active-mission" data-mission="${m.id}"><span class="am-icon">${icon("zap")}</span><span class="grow"><strong>${esc(m.title)}</strong><span>${esc(m.place)} &middot; ${rs(m.reward)}${m.slots?" &middot; "+esc(m.slots):""}</span></span><span class="am-chev">&rsaquo;</span></button>`).join("")}</section>`:""}`;
}
function viewHome(){
  const list=feedList();
  const comm=state.community?state.communities.find(c=>c.slug===state.community):null;
  const banner=comm?communityBanner(comm):"";
  const top=comm?banner:`${heroHtml()}${mobileHomeHtml()}${composerHtml()}`;
  if(!state.feed.loaded&&!list.length)return `${top}${sortbar()}${loadingState("Loading the real PULSE feed.")}`;
  const body=list.length?list.map(postCard).join("")
    :emptyState(state.community?"No posts here yet":"No posts yet",
      signedIn()?"Be the first to share something useful.":"Real posts from the community will appear here. Log in to post the first one.",
      signedIn()?`<button class="btn" data-go="create">Create post</button>`:`<button class="btn" data-auth="signup">Create free account</button> <button class="btn soft" data-auth="login">Log in</button>`);
  const more=state.feed.hasMore?`<div class="loadmore"><button class="btn ghost" data-load-more ${state.feed.loading?"disabled":""}>${state.feed.loading?"Loading...":"Load more posts"}</button></div>`:"";
  const err=state.feed.error&&list.length?`<div class="card"><p>${esc(state.feed.error)}</p><button class="btn soft small" data-load-more>Try again</button></div>`:"";
  return `${top}${sortbar()}<div class="feed">${body}</div>${err}${more}`;
}
function communityBanner(c){
  const joined=state.joined.includes(c.slug);
  const owner=myId()&&String(c.owner_id||c.created_by||"")===String(myId());
  return `<div class="card comm-banner">${avatar(c.title,c.avatar_url,"lg")}<div class="grow"><h2>${esc(c.name)}</h2><p>${esc(c.description||"")}</p>
  <div class="chips"><span class="chip">${num(c.members??c.member_count)} members</span>${c.category?`<span class="chip">${esc(c.category)}</span>`:""}</div></div>
  <div class="stack">${signedIn()?`<button class="btn ${joined?"soft":""} small" data-join="${esc(c.slug)}">${joined?"Joined":"Join"}</button>
  ${joined?`<button class="btn ghost small" data-leave-community="${esc(c.id||c.slug)}">Leave</button>`:""}
  ${owner?`<button class="btn ghost small" data-edit-community="${esc(c.id||c.slug)}">Edit</button><button class="btn ghost small" data-delete-community="${esc(c.id||c.slug)}">Delete</button>`:""}
  <button class="btn ghost small" data-report="community:${esc(c.id||c.slug)}">Report</button>`:`<button class="btn small" data-auth="login">Log in to join</button>`}</div></div>`;
}
async function loadFeed(reset=false){
  if(state.feed.loading)return;state.feed.loading=true;
  const limit=20;
  const params=new URLSearchParams({limit:String(limit),sort:state.sort});
  if(state.community)params.set("community",state.community);
  if(!reset&&state.feed.nextCursor)params.set("cursor",state.feed.nextCursor);
  else if(!reset)params.set("offset",String(state.feed.offset));
  try{
    const d=await api("/pulse/posts?"+params.toString());
    const rows=asList(d);
    if(reset||!state.feed.loaded)state.posts=rows;
    else{const seen=new Set(state.posts.map(p=>String(p.id)));state.posts=[...state.posts,...rows.filter(p=>!seen.has(String(p.id)))]}
    state.feed.offset=state.posts.length;
    state.feed.nextCursor=d?.nextCursor??d?.next_cursor??null;
    state.feed.hasMore=d?.hasMore??d?.has_more??(rows.length>=limit);
    state.feed.error=null;
  }catch(e){
    /* Bootstrap posts stay visible; pagination failure is reported, not hidden. */
    state.feed.error="More posts could not load: "+e.message;
    if(reset&&!state.posts.length)state.feed.error=e.message;
    state.feed.hasMore=false;
  }
  state.feed.loading=false;state.feed.loaded=true;render();
}

/* ---------- Explore, communities, saved, ask ---------- */
function viewExplore(){
  if(state.explore===null)loadExplore();
  const ex=state.explore||{};
  const posts=asList(ex.posts).length?asList(ex.posts):state.posts;
  const comms=asList(ex.communities).length?asList(ex.communities):state.communities;
  const miss=asList(ex.missions).length?asList(ex.missions):state.missions;
  const users=asList(ex.users||ex.suggested_users);
  if(!posts.length&&!comms.length&&!miss.length)
    return `${head("Explore","Discover what is real","Trending posts, communities and paid missions.")}${state.explore===null?loadingState("Loading explore."):emptyState("Nothing to explore yet","Communities, posts and missions will appear here as people join.",signedIn()?`<button class="btn" data-go="create">Create the first post</button>`:`<button class="btn" data-auth="signup">Create free account</button>`)}`;
  const tiles=posts.slice(0,9).map((p,i)=>{
    const img=(Array.isArray(p.media)?p.media[0]:null);
    const url=typeof img==="string"?img:img?.url;
    return `<button class="tile ${GRADS[i%GRADS.length].replace("grad","media")}" data-open-post="${p.id}">${url?`<img src="${esc(url)}" alt="" loading="lazy">`:""}<small>${esc(commOf(p)?.name||("r/"+(p.community||"pulse")))}</small><strong>${esc(p.title)}</strong></button>`;
  }).join("");
  return `${head("Explore","Discover what is real","Trending posts, communities and paid missions from the live platform.")}
  ${stories()}
  ${tiles?`<div class="grid3">${tiles}</div>`:""}
  ${comms.length?`<h3 class="section-title">Communities</h3><div class="list">${comms.slice(0,6).map(communityRow).join("")}</div>`:""}
  ${users.length?`<h3 class="section-title">People to follow</h3><div class="list">${users.slice(0,6).map(userRow).join("")}</div>`:""}
  ${miss.length?`<h3 class="section-title">Paid missions</h3><div class="list">${miss.slice(0,4).map(missionCard).join("")}</div>`:""}`;
}
let exploreLoading=false;
async function loadExplore(){
  if(exploreLoading||state.explore!==null)return;exploreLoading=true;
  try{state.explore=await api("/pulse/explore")||{}}
  catch(e){state.explore={};state.feed.error=state.feed.error||null}
  exploreLoading=false;render();
}
function communityRow(c){
  const joined=state.joined.includes(c.slug);
  return `<div class="row-card">${avatar(c.title,c.avatar_url,"lg")}<div class="grow"><h3>${esc(c.name)}</h3><p>${esc(c.description||"")}</p>
  <div class="chips"><span class="chip">${num(c.members??c.member_count)} members</span>${c.category?`<span class="chip">${esc(c.category)}</span>`:""}</div></div>
  <div class="stack">${signedIn()?`<button class="btn ${joined?"soft":""} small" data-join="${esc(c.slug)}">${joined?"Joined":"Join"}</button>`:`<button class="btn small" data-auth="login">Join</button>`}
  <button class="linkbtn" data-community="${esc(c.slug)}">Open</button></div></div>`;
}
function userRow(u){
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
  return `<div class="row-card">${avatar(name,u.avatar_url)}<div class="grow"><h3><button class="namelink" data-user="${u.id}">${esc(name)}</button></h3>
  <p class="meta">${esc(u.city||"India")}${u.gritScore||u.grit_score?" · GritScore "+(u.gritScore||u.grit_score):""}${u.followers_count!==undefined?" · "+num(u.followers_count)+" followers":""}</p></div>
  ${signedIn()&&String(u.id)!==String(myId())?`<button class="btn soft small" data-follow="${u.id}">${u.is_following||u.following?"Following":"Follow"}</button> <button class="btn ghost small" data-message-user="${u.id}">Message</button>`:""}</div>`;
}
function viewCommunities(){
  return `${head("Communities","Find your people","Join a community, ask freely, share verified information.")}
  <div class="toolbar"><button class="btn" data-create-community>${icon("plus")} Create community</button></div>
  <div class="list">${state.communities.length?state.communities.map(communityRow).join("")
    :emptyState("No communities yet","Create the first community for your city, skill or interest.",`<button class="btn" data-create-community>Create community</button>`)}</div>`;
}
function viewSaved(){
  if(!signedIn())return needLogin("Saved");
  load("saved","/pulse/saved");
  const gate=cacheView("saved","Loading your saved posts.");if(gate)return head("Saved","Your saved posts","") + gate;
  const rows=asList(state.cache.saved?.posts||state.cache.saved);
  return `${head("Saved","Your saved posts","Everything you bookmarked, from your account.")}
  <div class="feed">${rows.length?rows.map(postCard).join(""):emptyState("Nothing saved yet","Tap the bookmark on any post and it will wait for you here.",`<button class="btn" data-go="explore">Explore posts</button>`)}</div>`;
}
function communityOptions(selected=""){
  if(!state.communities.length)return `<option value="">No communities yet</option>`;
  return state.communities.map(c=>`<option value="${esc(c.slug)}" ${c.slug===selected?"selected":""}>${esc(c.name)}</option>`).join("");
}
function viewAsk(){
  const qs=state.posts.filter(p=>p.kind==="QUESTION");
  return `${head("Ask PULSE","Ask. Get real answers.","Questions go to people who actually know the place, price or skill.")}
  ${signedIn()?`<div class="card" style="margin-bottom:16px"><form class="form" id="askForm">
    <div class="field"><label>Your question</label><input name="title" required maxlength="140" placeholder="Example: Best laptop service centre in Anna Nagar?"></div>
    <div class="field"><label>Details</label><textarea name="body" rows="3" placeholder="Add budget, area, deadline or what you already tried."></textarea></div>
    <div class="field"><label>Community</label><select name="community" required>${communityOptions(state.community||"")}</select></div>
    <button class="btn">Post question</button></form></div>`
  :`<div class="card" style="margin-bottom:16px"><p>Log in to ask the community.</p><button class="btn" data-auth="login">Log in</button></div>`}
  <div class="feed">${qs.length?qs.map(postCard).join(""):emptyState("No questions yet","Questions from the community will appear here.")}</div>`;
}
function viewCreate(){
  if(!signedIn())return needLogin("Create");
  return `${head("Create","Share something useful","Post information, ask a question, add photos or a video, or run a poll.")}
  <div class="card"><form class="form" id="createForm">
   <div class="field"><label>Title</label><input name="title" required maxlength="140" placeholder="Write a clear title"></div>
   <div class="field"><label>Caption</label><textarea name="body" rows="4" placeholder="What should people know?"></textarea></div>
   <div class="field"><label>Community</label><select name="community" required>${communityOptions(state.community||"")}</select></div>
   <div class="field"><label>Photos or video</label><input name="mediaFiles" type="file" accept="image/*,video/*" multiple><p class="meta">Uploaded to PULSE and attached to your post.</p></div>
   <div class="field"><label>Poll options (optional, one per line, 2 to 6)</label><textarea name="pollOptions" rows="3" placeholder="Option one&#10;Option two"></textarea></div>
   <button class="btn">${icon("plus")} Publish post</button></form></div>`;
}

/* ---------- Missions, earn, wallet, score ---------- */
function normMission(m){
  return {id:m.id,title:m.title,business:m.business||m.business_name||"Business",reward:m.reward,
    time:m.deadline?"Due "+fmtDate(m.deadline):"Flexible",
    slots:m.slots!==undefined?Math.max(0,(m.slots||0)-(m.slots_filled||0))+" slots left":"",
    place:m.location||"Online",desc:m.description||"",category:m.category||"",status:m.my_status||m.status||""};
}
function missionCard(raw){
  const m=raw.business!==undefined&&raw.desc!==undefined?raw:normMission(raw);
  return `<div class="row-card mission"><span class="mission-thumb">${icon("briefcase")}</span><div class="grow"><h3>${esc(m.title)}</h3><p>${m.desc?esc(m.desc):esc(m.business)}</p>
  <div class="mission-meta"><span>${icon("pin")} ${esc(m.place)}</span>${m.category?`<span>${esc(m.category)}</span>`:""}<span>${m.time}</span></div></div>
  <div class="stack right"><span class="reward">${rs(m.reward)}</span>${m.slots?`<span class="meta">${m.slots}</span>`:""}<button class="btn soft small" data-mission="${m.id}">View Details</button></div></div>`;
}
function viewEarn(){
  const f=state.missionFilter;
  const me=state.me;
  const cats=[...new Set(state.missions.map(m=>m.category).filter(Boolean))];
  return `${head("Earn","Earn with Real Missions","Complete simple tasks, share verified information and get paid.")}
  <div class="cat-chips"><button class="${!f.category?"active":""}" data-mission-cat="">All</button>${cats.map(c=>`<button class="${f.category===c?"active":""}" data-mission-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
  ${signedIn()&&me?`<div class="stats-grid" style="margin-bottom:16px"><div class="stat"><span>Available balance</span><strong>${rs(me.wallet?.balance)}</strong></div>
    <div class="stat"><span>Missions approved</span><strong>${num(me.gritScore?.stats?.approved)}</strong></div></div>`
    :signedIn()?"":`<div class="card" style="margin-bottom:16px"><p>Browse real paid missions. Log in to accept one and earn.</p><button class="btn" data-auth="login">Log in</button> <button class="btn soft" data-auth="signup">Create account</button></div>`}
  <div class="card" style="margin-bottom:16px"><form class="form filters" id="missionFilterForm">
    <div class="field"><label>Search</label><input name="q" value="${esc(f.q)}" placeholder="Price check, app test, store..."></div>
    <div class="field"><label>Category</label><input name="category" value="${esc(f.category)}" placeholder="Any category"></div>
    <div class="field"><label>Minimum reward (Rs)</label><input name="minReward" type="number" min="0" value="${esc(f.minReward)}" placeholder="Any"></div>
    <div class="field"><label>Sort</label><select name="sort">
      ${[["","Recommended"],["reward_desc","Highest reward"],["reward_asc","Lowest reward"],["newest","Newest"],["deadline","Deadline soon"]].map(o=>`<option value="${o[0]}" ${f.sort===o[0]?"selected":""}>${o[1]}</option>`).join("")}
    </select></div>
    <div class="filter-actions"><button class="btn">Apply filters</button><button class="btn ghost" type="button" data-clear-mission-filter>Clear</button></div>
  </form></div>
  <div class="list">${state.missions.length?state.missions.map(missionCard).join("")
    :emptyState("No missions match","No live paid missions match these filters right now. Check back soon or clear the filters.")}</div>`;
}
async function loadMissions(){
  const f=state.missionFilter;const params=new URLSearchParams();
  if(f.q)params.set("q",f.q);if(f.category)params.set("category",f.category);
  if(f.minReward)params.set("minReward",f.minReward);if(f.sort)params.set("sort",f.sort);
  try{const d=await api("/pulse/missions?"+params.toString());state.missions=asList(d).map(normMission)}
  catch(e){
    /* Fall back to client filtering of bootstrap missions only when unfiltered load fails is wrong;
       show the real error and keep previous list visible. */
    toast("Missions could not load: "+e.message);
    if(f.q||f.category||f.minReward||f.sort){
      const q=f.q.toLowerCase();
      state.missions=state.missions.filter(m=>(!q||(m.title+m.desc+m.business).toLowerCase().includes(q))&&(!f.minReward||Number(m.reward)>=Number(f.minReward)));
    }
  }
  state.missionsLoaded=true;render();
}
function missionModal(id){
  const m=state.missions.find(x=>String(x.id)===String(id));
  if(!m){toast("Mission not found. Refresh the list.");return}
  modal(`<div class="modal-head"><div><div class="eyebrow">Paid mission</div><h2>${esc(m.title)}</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></div>
  <p style="color:var(--muted)">${esc(m.business)} · ${esc(m.place)} · ${esc(m.time)}${m.slots?" · "+esc(m.slots):""}</p>
  <div class="reward" style="font-size:34px">${rs(m.reward)}</div><p>${esc(m.desc)}</p>
  <h3>Evidence needed</h3><p>Clear photo or screenshot, location or link, and a short honest summary. Fake evidence lowers GritScore and blocks payout.</p>
  ${signedIn()?`<button class="btn" data-accept="${m.id}">Accept mission</button> <button class="btn ghost" data-report="mission:${m.id}">Report mission</button>`
    :`<button class="btn" data-auth="login">Log in to accept</button>`}`);
}
function evidenceModal(id){
  modal(`<div class="modal-head"><div><div class="eyebrow">Evidence</div><h2>Submit proof</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></div>
  <form class="form" id="evidenceForm" data-id="${id}">
   <div class="field"><label>Evidence summary</label><textarea name="summary" required rows="4" placeholder="What did you check, where, and what did you find?"></textarea></div>
   <div class="field"><label>Evidence link (optional)</label><input name="link" type="url" placeholder="https://"></div>
   <div class="field"><label>Photos or files (up to 5)</label><input name="files" type="file" multiple accept="image/*,video/*,.pdf"></div>
   <label><input type="checkbox" required> This evidence is genuine and collected by me.</label>
   <button class="btn">Submit for review</button></form>`);
}
function evidenceLinks(ev){
  if(!ev)return"";
  const files=[...(ev.files||[]),...(ev.file_urls||[])];
  return `${ev.summary?`<p>${esc(ev.summary)}</p>`:""}
   ${ev.link?`<p><button class="linkbtn" data-evidence="${esc(ev.link)}">Open evidence link</button></p>`:""}
   ${files.map((f,i)=>{const url=typeof f==="string"?f:f.url;return url?`<p><button class="linkbtn" data-evidence="${esc(url)}">Open evidence file ${i+1}</button></p>`:""}).join("")}`;
}
function viewWallet(){
  if(!signedIn())return needLogin("Wallet");
  load("me","/pulse/me");const gate=cacheView("me","Loading your wallet.");if(gate)return head("Wallet","Your earnings","")+gate;
  const me=state.cache.me;state.me=me;const w=me.wallet||{};
  return `${head("Wallet","Your earnings","Withdraw to UPI after a mission is approved. Payouts are processed by admin.")}
  <div class="stats-grid"><div class="stat"><span>Available</span><strong>${rs(w.balance)}</strong></div>
  <div class="stat"><span>Pending review</span><strong>${rs(w.pendingReview??w.pending_review)}</strong></div>
  <div class="stat"><span>Total earned</span><strong>${rs(w.totalEarned??w.total_earned)}</strong></div>
  <div class="stat"><span>GritScore</span><strong>${num(me.gritScore?.score)}</strong></div></div>
  <div class="card" style="margin-top:16px"><h3>Withdraw to UPI</h3><form class="form" id="withdrawForm">
   <div class="field"><label>Amount (Rs, minimum 100)</label><input name="amount" type="number" min="100" max="${Number(w.balance||0)}" required></div>
   <div class="field"><label>UPI ID</label><input name="upi" required placeholder="yourname@okbank" pattern=".+@.+"></div>
   <button class="btn">Request withdrawal</button></form></div>
  ${asList(w.withdrawals).length?`<h3 class="section-title">Withdrawals</h3><div class="list">${asList(w.withdrawals).map(x=>`<div class="row-card"><div class="grow"><h3>${rs(x.amount)} to ${esc(x.upi_id||x.upiId||"")}</h3><p class="meta">${esc(x.status)} · ${fmtDate(x.created_at)}</p></div></div>`).join("")}</div>`:""}`;
}
function viewScore(){
  if(!signedIn())return needLogin("GritScore");
  load("me","/pulse/me");const gate=cacheView("me","Loading your proof card.");if(gate)return head("GritScore","Proof people can trust","")+gate;
  const me=state.cache.me;state.me=me;const g=me.gritScore||{},u=me.user||{};
  const name=((u.first_name||"")+" "+(u.last_name||"")).trim()||u.name||"PULSE contributor";
  const approved=Number(g.stats?.approved||0),rejected=Number(g.stats?.rejected||0);
  const accuracy=approved+rejected?Math.round(approved/(approved+rejected)*100)+"%":"—";
  const tier=Number(g.score||0)>=700?"Trusted Contributor":Number(g.score||0)>=500?"Rising Contributor":"Contributor";
  const rankIdx=state.leaderboard.findIndex(x=>String(x.id)===String(u.id));
  return `<div class="score-hero"><h2>Your GritScore</h2>
  <div class="score-shield"><span class="laurel left">${icon("trophy")}</span><div class="shield-core">${icon("shield")}<strong>${num(g.score)}</strong><span>/ 900</span></div><span class="laurel right">${icon("trophy")}</span></div>
  <div class="score-tier">${tier} <span class="verified">${icon("check")}</span></div>
  <div class="score-scale"><i style="width:${Math.min(100,Math.max(0,(Number(g.score||0)-300)/600*100))}%"></i></div>
  <div class="scale-nums"><span>300</span><span>600</span><span>750</span><span>900</span></div>
  <div class="score-stats">
   <div>${icon("briefcase")}<span>Missions</span><strong>${num(approved)}</strong></div>
   <div>${icon("check")}<span>Accuracy</span><strong>${accuracy}</strong></div>
   <div>${icon("shield")}<span>Reliability</span><strong>${approved+rejected?(accuracy==="—"?"—":Number(accuracy.replace("%",""))>=90?"High":Number(accuracy.replace("%",""))>=70?"Good":"Building"):"—"}</strong></div>
   <div>${icon("trophy")}<span>Rank</span><strong>${rankIdx>=0?"#"+(rankIdx+1):"—"}</strong></div></div>
  <p class="score-name">${esc(name)} · computed from your real PULSE activity</p>
  <button class="btn" data-share-score>Share proof card</button></div>
  ${g.breakdown?`<div class="card" style="margin-top:16px"><h3>Score breakdown</h3>${Object.entries(g.breakdown).map(([k,v])=>`<p>${esc(k)}: <strong>${Number(v)>0?"+":""}${esc(v)}</strong></p>`).join("")}
  <p style="color:var(--muted)">Complete paid missions to gain the most points. Rejected evidence reduces your score.</p></div>`:""}`;
}
function viewMyMissions(){
  if(!signedIn())return needLogin("My missions");
  load("myMissions","/pulse/my-missions");const gate=cacheView("myMissions","Loading your missions.");if(gate)return head("My missions","","")+gate;
  const rows=asList(state.cache.myMissions);
  return `${head("My missions","Accepted, submitted and approved","Track every mission and its review status.")}
  <div class="list">${rows.length?rows.map(m=>`<div class="row-card"><div class="grow"><h3>${esc(m.title)}</h3>
    <p>${esc(m.business_name||m.business||"")} · ${rs(m.reward)} · ${esc(m.location||"")}</p>
    <p class="meta">Status: ${esc(m.status)}${m.review_note?" · "+esc(m.review_note):""}</p>${evidenceLinks(m.evidence)}
    <div class="row-actions">${m.status==="ACCEPTED"?`<button class="btn small" data-submit-mission="${m.mission_id||m.id}">Submit evidence</button>`:""}
    ${(m.submission_id||m.id)&&["IN_REVIEW","REJECTED","APPROVED"].includes(m.status)?`<button class="btn ghost small" data-dispute="${m.submission_id||m.id}">Raise dispute</button>`:""}</div>
    </div></div>`).join("")
    :emptyState("No missions yet","Accept a paid mission and it will be tracked here.",`<button class="btn" data-go="earn">Browse paid missions</button>`)}</div>`;
}
function viewLeaderboard(){
  load("leaderboard","/pulse/leaderboard");const gate=cacheView("leaderboard","Loading top contributors.");if(gate)return head("Leaderboard","Top contributors","")+gate;
  const rows=asList(state.cache.leaderboard);state.leaderboard=rows;
  return `${head("Leaderboard","Top contributors","Ranked by approved missions and community posts.")}
  <div class="list">${rows.length?rows.map((x,i)=>{const name=x.name||((x.first_name||"")+" "+(x.last_name||"")).trim()||"Member";
    return `<div class="row-card">${avatar(name,x.avatar_url)}<div class="grow"><h3>#${i+1} <button class="namelink" data-user="${x.id}">${esc(name)}</button></h3>
    <p class="meta">${esc(x.city||"India")} · ${num(x.approved)} approved missions · ${num(x.posts)} posts · GritScore ${num(x.gritScore??x.grit_score)}</p></div>
    ${signedIn()&&String(x.id)!==String(myId())?`<button class="btn soft small" data-follow="${x.id}">${x.is_following?"Following":"Follow"}</button>`:""}</div>`}).join("")
    :emptyState("No contributors yet","Complete a mission or post something useful to appear here.")}</div>`;
}

/* ---------- Profile (own + other users), settings ---------- */
function profileHeader(u,stats,actions){
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim()||"Member";
  return `<div class="profile-head"><span class="ring" style="width:96px;height:96px">${avatar(name,u.avatar_url,"lg")}</span>
  <div class="grow"><h1 style="margin:0;font:800 28px Syne,sans-serif">${esc(name)}${u.is_verified||u.verified?` <span class="verified" title="Verified">${icon("check")}</span>`:""}</h1>
  <div class="meta">${esc(u.bio||"PULSE contributor")}${u.city?" · "+esc(u.city):""}</div>
  <div class="profile-stats">
   <div><strong>${num(stats.posts)}</strong><span>posts</span></div>
   <div><strong>${num(stats.followers)}</strong><span>followers</span></div>
   <div><strong>${num(stats.following)}</strong><span>following</span></div>
   <div><strong>${num(stats.score)}</strong><span>GritScore</span></div></div>
  <div class="row-actions">${actions}</div></div></div>`;
}
function viewProfile(){
  if(!signedIn())return needLogin("Profile");
  load("me","/pulse/me");const gate=cacheView("me","Loading your profile.");if(gate)return head("Profile","","")+gate;
  const me=state.cache.me;state.me=me;const u=me.user||{},g=me.gritScore||{};
  const myPosts=state.posts.filter(p=>isMine(p));
  return `${profileHeader(u,{posts:g.stats?.posts??u.posts_count,followers:u.followers_count,following:u.following_count,score:g.score},
    `<button class="btn small" data-go="gritscore">View GritScore</button>
     <button class="btn soft small" data-go="settings">Edit profile</button>
     <label class="btn ghost small file-btn">Change photo<input type="file" accept="image/*" data-avatar-upload hidden></label>
     <button class="btn ghost small" data-logout>Log out</button>`)}
  <div class="tabs"><button class="active">${icon("grid")}Posts</button><button data-go="saved">${icon("bookmark")}Saved</button><button data-go="mymissions">${icon("wallet")}My missions</button><button data-go="gritscore">${icon("shield")}Proof</button></div>
  <div class="feed">${myPosts.length?myPosts.map(postCard).join(""):emptyState("No posts in this feed yet","Your published posts will appear here.",`<button class="btn" data-go="create">Create post</button>`)}</div>`;
}
function viewUserProfile(){
  const id=state.profileUser;if(!id)return viewHome();
  load("user:"+id,`/pulse/users/${id}/profile`);
  const gate=cacheView("user:"+id,"Loading profile.");if(gate)return head("Profile","","")+gate;
  const d=state.cache["user:"+id]||{};const u=d.user||d;
  const posts=asList(d.posts);
  const following=u.is_following||u.following||d.is_following;
  return `<button class="linkbtn backlink" data-go="home">${icon("back")} Back</button>
  ${profileHeader(u,{posts:u.posts_count??posts.length,followers:u.followers_count,following:u.following_count,score:u.gritScore??u.grit_score},
    signedIn()&&String(id)!==String(myId())
      ?`<button class="btn small" data-follow="${id}">${following?"Following":"Follow"}</button>
        <button class="btn soft small" data-message-user="${id}">Message</button>
        <button class="btn ghost small" data-report="user:${id}">Report</button>`
      :signedIn()?`<button class="btn soft small" data-go="settings">Edit profile</button>`
      :`<button class="btn small" data-auth="login">Log in to follow</button>`)}
  <div class="tabs"><button class="active">${icon("grid")}Posts</button></div>
  <div class="feed">${posts.length?posts.map(postCard).join(""):emptyState("No posts yet","This contributor has not posted yet.")}</div>`;
}
function viewSettings(){
  if(!signedIn())return needLogin("Settings");
  load("me","/pulse/me");const gate=cacheView("me","Loading settings.");if(gate)return head("Settings","Your account","")+gate;
  const me=state.cache.me;state.me=me;const u=me.user||{},st=me.settings||{};
  return `${head("Settings","Your account","Light theme is on. Privacy and notifications are in your control.")}
  <div class="card"><div class="row-actions" style="margin-bottom:14px">${avatar(((u.first_name||"")+" "+(u.last_name||"")).trim(),u.avatar_url,"lg")}
   <label class="btn ghost small file-btn">Upload profile photo<input type="file" accept="image/*" data-avatar-upload hidden></label></div>
  <form class="form" id="profileForm">
   <div class="field"><label>First name</label><input name="firstName" value="${esc(u.first_name||"")}"></div>
   <div class="field"><label>Last name</label><input name="lastName" value="${esc(u.last_name||"")}"></div>
   <div class="field"><label>City</label><input name="city" value="${esc(u.city||"")}"></div>
   <div class="field"><label>Bio</label><textarea name="bio" rows="3">${esc(u.bio||"")}</textarea></div>
   <button class="btn">Save profile</button></form></div>
  <div class="card" style="margin-top:16px"><h3>Preferences</h3><form class="form" id="prefsForm">
   <label><input type="checkbox" name="notifyMissions" ${st.notifyMissions!==false?"checked":""}> Notify me about new missions</label>
   <label><input type="checkbox" name="notifyMessages" ${st.notifyMessages!==false?"checked":""}> Notify me about messages</label>
   <label><input type="checkbox" name="publicProfile" ${st.publicProfile!==false?"checked":""}> Public profile</label>
   <div class="field"><label>Appearance</label><select><option>Light theme</option></select></div>
   <button class="btn">Save preferences</button></form></div>
  ${u.role==="ADMIN"?`<div class="card" style="margin-top:16px"><h3>Admin</h3><p style="color:var(--muted)">Review submissions, users, businesses, payments, reports and disputes.</p><button class="btn ghost" data-go="admin">Open admin</button></div>`:""}`;
}

/* ---------- Messages + notifications ---------- */
function viewMessages(){
  if(!signedIn())return needLogin("Messages");
  if(state.thread)return viewThread();
  load("messages","/pulse/messages");const gate=cacheView("messages","Loading your conversations.");if(gate)return head("Messages","Conversations","")+gate;
  const rows=asList(state.cache.messages?.conversations||state.cache.messages);
  const seen=new Set(),convs=[];
  rows.forEach(m=>{const oid=m.other_id||m.user_id||m.id;if(oid&&!seen.has(String(oid))){seen.add(String(oid));convs.push({...m,other_id:oid})}});
  return `${head("Messages","Conversations","Real messages with contributors and businesses.")}
  <div class="list">${convs.length?convs.map(m=>`<button class="row-card as-button" data-thread="${m.other_id}">
    ${avatar(m.other_name||m.name||"Member",m.other_avatar||m.avatar_url)}
    <span class="grow"><strong>${esc(m.other_name||m.name||"Member")}</strong>
    <span class="meta block">${esc(m.last_message||m.body||"")}</span>
    <span class="meta">${timeAgo(m.last_at||m.created_at)}</span></span>
    ${Number(m.unread_count||m.unread||0)?`<span class="badge">${num(m.unread_count||m.unread)}</span>`:""}</button>`).join("")
    :emptyState("No conversations yet","Search for a person above, open their profile and send the first message.")}</div>`;
}
function viewThread(){
  const id=state.thread;
  load("thread:"+id,`/pulse/messages/${id}`);
  const gate=cacheView("thread:"+id,"Loading conversation.");if(gate)return head("Messages","","")+gate;
  const d=state.cache["thread:"+id]||{};
  const rows=asList(d.messages||d);
  const other=d.user||d.other||{};
  const name=other.name||((other.first_name||"")+" "+(other.last_name||"")).trim()||rows.find(m=>String(m.sender_id)!==String(myId()))?.sender_name||"Member";
  return `<button class="linkbtn backlink" data-close-thread>${icon("back")} All conversations</button>
  <div class="row-card" style="margin-bottom:14px">${avatar(name,other.avatar_url)}<div class="grow"><h3><button class="namelink" data-user="${id}">${esc(name)}</button></h3><p class="meta">PULSE conversation</p></div></div>
  <div class="thread">${rows.length?rows.map(m=>{
      const mine=String(m.sender_id||m.from_id||"")===String(myId());
      return `<div class="bubble ${mine?"mine":"theirs"}"><p>${esc(m.body||m.content||"")}</p><span class="meta">${timeAgo(m.created_at)}${mine&&m.is_read?" · read":""}</span></div>`;
    }).join(""):`<div class="card empty"><p>No messages yet. Say hello.</p></div>`}</div>
  <form class="comment-form thread-form" data-msg-to="${id}"><input name="body" required maxlength="2000" placeholder="Write a message" aria-label="Message"><button class="btn small">${icon("send")} Send</button></form>`;
}
function viewNotifications(){
  if(!signedIn())return needLogin("Notifications");
  load("notifications","/pulse/notifications");const gate=cacheView("notifications","Loading notifications.");if(gate)return head("Notifications","","")+gate;
  const rows=asList(state.cache.notifications?.notifications||state.cache.notifications);
  return `${head("Notifications","Approvals, replies and payments","Tap a notification to open what it is about.")}
  <div class="toolbar"><button class="btn soft small" data-notif-read>Mark all read</button></div>
  <div class="list">${rows.length?rows.map(n=>`<button class="row-card as-button ${n.is_read?"":"unread"}" data-notif='${esc(JSON.stringify({link:n.link||n.url||"",targetType:n.target_type||n.targetType||"",targetId:n.target_id||n.targetId||""}))}'>
    ${avatar(n.title||"P",null)}<span class="grow"><strong>${esc(n.title||"Update")}${n.is_read?"":" (new)"}</strong>
    <span class="meta block">${esc(n.message||n.body||"")}</span><span class="meta">${timeAgo(n.created_at)}</span></span></button>`).join("")
    :emptyState("No notifications yet","Approvals, replies and payment updates will appear here.")}</div>`;
}
function openNotification(n){
  const link=String(n.link||"");
  const type=String(n.targetType||"").toLowerCase(),id=n.targetId;
  if(type==="post"&&id){go("home");setTimeout(()=>{const el=document.querySelector(`[data-post="${CSS.escape(String(id))}"]`);if(el)el.scrollIntoView({behavior:"smooth",block:"center"});else toast("That post is not in the current feed. Search for it above.")},80);return}
  if(type==="mission"||type==="submission"){go("mymissions");return}
  if(type==="message"||type==="user"){if(id){state.thread=id;go("messages")}else go("messages");return}
  if(type==="wallet"||type==="payment"){go("wallet");return}
  if(type==="campaign"||type==="business"){go("business");return}
  if(link){
    const m=link.match(/(home|explore|communities|ask|earn|wallet|gritscore|business|messages|notifications|profile|settings|saved|mymissions|leaderboard|admin)/);
    if(m){go(m[1]);return}
    if(/^https?:\/\//.test(link)&&link.includes(location.host)){location.href=link;return}
  }
  toast("Nothing to open for this notification");
}

/* ---------- Business: campaigns, profile, team, billing ---------- */
function bizTabs(){
  return `<div class="sortbar tabs-scroll">${[["campaigns","Campaigns"],["profile","Business profile"],["team","Team"],["billing","Billing"]].map(t=>
    `<button class="${state.bizTab===t[0]?"active":""}" data-biz-tab="${t[0]}">${t[1]}</button>`).join("")}</div>`;
}
function viewBusiness(){
  if(!signedIn())return needLogin("For business");
  const headHtml=head("Business","Business Dashboard","Run research campaigns, get real insights from the community.");
  if(state.bizTab==="profile")return headHtml+bizTabs()+bizProfileView();
  if(state.bizTab==="team")return headHtml+bizTabs()+bizTeamView();
  if(state.bizTab==="billing")return headHtml+bizTabs()+bizBillingView();
  load("campaigns","/pulse/business/campaigns");load("bizSubs","/pulse/business/submissions");
  const gate=cacheView("campaigns","Loading your campaigns.");if(gate)return headHtml+bizTabs()+gate;
  const camps=asList(state.cache.campaigns),subs=asList(state.cache.bizSubs);
  const live=camps.filter(c=>c.payment_status==="PAID"&&c.status!=="CLOSED").length;
  const paid=camps.filter(c=>c.payment_status==="PAID").reduce((a,c)=>a+Number(c.budget_inr||0),0);
  return `${headHtml}${bizTabs()}
  <div class="stats-grid"><div class="stat"><span>Active Campaigns</span><strong>${num(live)}</strong></div>
  <div class="stat"><span>Total Submissions</span><strong>${num(subs.length)}</strong></div>
  <div class="stat"><span>Approved</span><strong>${num(subs.filter(s=>s.status==="APPROVED").length)}</strong></div>
  <div class="stat"><span>Total Spend</span><strong>${rs(paid)}</strong></div></div>
  <div class="card" style="margin-top:16px"><h3>Create research campaign</h3><form class="form" id="campaignForm">
   <div class="field"><label>Business name</label><input name="business" placeholder="Your brand"></div>
   <div class="field"><label>Campaign title</label><input name="title" required placeholder="Competitor price check, Chennai"></div>
   <div class="field"><label>Category</label><input name="category" placeholder="Price research, app testing..."></div>
   <div class="field"><label>Reward per contributor (Rs)</label><input name="reward" type="number" min="10" required placeholder="300"></div>
   <div class="field"><label>Contributors needed</label><input name="slots" type="number" min="1" required placeholder="20"></div>
   <div class="field"><label>Location</label><input name="location" value="Online"></div>
   <div class="field"><label>Instructions</label><textarea name="desc" rows="3" required placeholder="Exactly what should contributors check and upload?"></textarea></div>
   <button class="btn">Create and pay</button></form>
   <p style="color:var(--muted)">Budget = reward x contributors. Mission publishes only after payment succeeds.</p></div>
  ${camps.length?`<h3 class="section-title">Your campaigns</h3><div class="list">${camps.map(c=>`<div class="row-card"><div class="grow">
    <h3>${esc(c.name||c.title)}</h3>
    <p class="meta">${rs(c.budget_inr)} · ${esc(c.payment_status||"")} · ${esc(c.status||"")} · escrow ${rs(c.escrow_inr)} · ${num(c.submissions)} submissions, ${num(c.approved)} approved</p>
    <div class="row-actions">
    ${c.payment_status!=="PAID"?`<button class="btn small" data-pay-campaign="${c.id}">Pay ${rs(c.budget_inr)}</button><button class="btn soft small" data-pay-wallet="${c.id}">Pay from wallet</button>`:""}
    <button class="btn ghost small" data-edit-campaign="${c.id}">Edit</button>
    <button class="btn ghost small" data-campaign-analytics="${c.id}">Analytics</button>
    <button class="btn ghost small" data-campaign-csv="${c.id}">${icon("download")} CSV report</button>
    ${c.status!=="CLOSED"?`<button class="btn ghost small" data-close-campaign="${c.id}">Close and refund unused escrow</button>`:""}
    </div></div></div>`).join("")}</div>`:`<div style="margin-top:16px">${emptyState("No campaigns yet","Create your first research campaign above.")}</div>`}
  ${subs.length?`<h3 class="section-title">Submissions</h3><div class="list">${subs.map(submissionRow).join("")}</div>`:""}`;
}
function submissionRow(s){
  return `<div class="row-card"><div class="grow"><h3>${esc(s.title)}</h3>
  <p>${esc(s.contributor||s.contributor_name||"")} · ${rs(s.reward)} · ${esc(s.status)}</p>${evidenceLinks(s.evidence)}
  ${s.status==="IN_REVIEW"?`<div class="row-actions"><button class="btn small" data-review="${s.id}:1">Approve and pay</button><button class="btn ghost small" data-review="${s.id}:0">Reject</button></div>`:""}
  </div></div>`;
}
function bizProfileView(){
  load("bizProfile","/pulse/business/profile");
  const gate=cacheView("bizProfile","Loading business profile.");
  if(gate&&state.cacheErr.bizProfile)return `<div class="card"><h3>Set up your business profile</h3><p style="color:var(--muted)">No business profile found yet. Create one below.</p>${bizProfileForm({})}</div>`;
  if(gate)return gate;
  const b=state.cache.bizProfile?.business||state.cache.bizProfile||{};
  const status=b.verification_status||b.verify_status||(b.is_verified||b.verified?"VERIFIED":"PENDING");
  return `<div class="card"><h3>Business profile</h3>
  <div class="chips" style="margin-bottom:14px"><span class="chip">Verification: ${esc(status)}</span>${b.gstin?`<span class="chip">GSTIN on file</span>`:""}</div>
  ${status!=="VERIFIED"?`<p style="color:var(--muted)">Verification is reviewed by the PULSE team. Complete every field below so review is fast.</p>`:""}
  ${bizProfileForm(b)}</div>`;
}
function bizProfileForm(b){
  return `<form class="form" id="bizProfileForm">
   <div class="field"><label>Business name</label><input name="name" required value="${esc(b.name||b.business_name||"")}"></div>
   <div class="field"><label>Category</label><input name="category" value="${esc(b.category||"")}" placeholder="Retail, fintech, D2C..."></div>
   <div class="field"><label>Website</label><input name="website" type="url" value="${esc(b.website||"")}" placeholder="https://"></div>
   <div class="field"><label>City</label><input name="city" value="${esc(b.city||"")}"></div>
   <div class="field"><label>GSTIN (optional)</label><input name="gstin" value="${esc(b.gstin||"")}"></div>
   <div class="field"><label>About</label><textarea name="description" rows="3">${esc(b.description||b.about||"")}</textarea></div>
   <button class="btn">Save business profile</button></form>`;
}
function bizTeamView(){
  load("bizTeam","/pulse/business/team");const gate=cacheView("bizTeam","Loading team.");if(gate)return gate;
  const rows=asList(state.cache.bizTeam?.members||state.cache.bizTeam);
  return `<div class="card"><h3>Team members</h3>
  <div class="list">${rows.length?rows.map(m=>{const name=m.name||((m.first_name||"")+" "+(m.last_name||"")).trim()||m.email||"Member";
    return `<div class="row-card">${avatar(name,m.avatar_url)}<div class="grow"><h3>${esc(name)}</h3><p class="meta">${esc(m.email||"")} · ${esc(m.role||"MEMBER")}</p></div>
    <button class="btn ghost small" data-remove-team="${m.user_id||m.id}">Remove</button></div>`}).join("")
    :`<p style="color:var(--muted)">No team members yet. Invite a teammate by email.</p>`}</div>
  <form class="form" id="teamForm" style="margin-top:16px">
   <div class="field"><label>Invite by email</label><input name="email" type="email" required placeholder="teammate@company.com"></div>
   <div class="field"><label>Role</label><select name="role"><option value="MEMBER">Member</option><option value="ADMIN">Admin</option><option value="REVIEWER">Reviewer</option></select></div>
   <button class="btn">Add team member</button></form></div>`;
}
function bizBillingView(){
  load("bizBilling","/pulse/business/billing");const gate=cacheView("bizBilling","Loading billing.");if(gate)return gate;
  const b=state.cache.bizBilling||{};
  const sub=b.subscription||b.plan||{};
  const invoices=asList(b.invoices||b.payments||b.transactions);
  return `<div class="stats-grid">
   <div class="stat"><span>Current plan</span><strong>${esc(sub.plan||sub.name||b.plan_name||"Free")}</strong></div>
   <div class="stat"><span>Plan status</span><strong>${esc(sub.status||b.status||"Active")}</strong></div>
   <div class="stat"><span>Escrow balance</span><strong>${rs(b.escrow_balance??b.escrow_inr)}</strong></div>
   <div class="stat"><span>Total spent</span><strong>${rs(b.total_spent??b.totalSpent)}</strong></div></div>
  <div class="card" style="margin-top:16px"><h3>Subscription</h3>
   <p style="color:var(--muted)">Upgrade for lower platform fees and priority review. Payment is confirmed by the server before the plan changes.</p>
   <div class="row-actions">${[["basic","Basic Rs 499 / 30 days"],["pro","Pro Rs 1,499 / 30 days"]].map(([plan,label])=>`<button class="btn ${String(sub.plan||"").toLowerCase()===plan?"soft":""} small" data-subscription="${plan}">${label}${String(sub.plan||"").toLowerCase()===plan?" (current)":""}</button>`).join("")}</div></div>
  ${invoices.length?`<h3 class="section-title">Billing history</h3><div class="list">${invoices.map(x=>`<div class="row-card"><div class="grow">
    <h3>${esc(x.description||x.type||"Payment")}</h3><p class="meta">${rs(x.amount??x.amount_inr)} · ${esc(x.status||"")} · ${fmtDate(x.created_at)}</p></div></div>`).join("")}</div>`
    :`<div style="margin-top:16px">${emptyState("No billing history yet","Campaign payments and subscription charges will appear here.")}</div>`}`;
}
async function payCampaign(id,method){
  try{
    const r=await post(`/pulse/campaigns/${id}/pay`,method?{method}:{});
    if(r.paid){toast("Campaign paid and live");invalidate("campaigns","bizBilling");render();return}
    await new Promise((res,rej)=>{if(window.Razorpay)return res();const sc=document.createElement("script");sc.src="https://checkout.razorpay.com/v1/checkout.js";sc.onload=res;sc.onerror=rej;document.head.appendChild(sc)});
    new window.Razorpay({key:r.keyId,order_id:r.orderId,amount:Math.round(r.amount*100),currency:"INR",name:"Grit&Gigs PULSE",description:"Campaign escrow payment",
      handler:async resp=>{try{await post("/pulse/payments/verify",{campaignId:id,razorpayOrderId:resp.razorpay_order_id,razorpayPaymentId:resp.razorpay_payment_id,razorpaySignature:resp.razorpay_signature});
        toast("Payment verified, campaign live");invalidate("campaigns","bizBilling");render()}catch(e){toast(e.message)}}}).open();
  }catch(e){toast(e.message)}
}

/* ---------- Admin ---------- */
const ADMIN_TABS=[["submissions","Submissions","/pulse/admin/submissions"],["users","Users","/pulse/admin/users"],
 ["businesses","Businesses","/pulse/admin/businesses"],["missions","Missions","/pulse/admin/missions"],
 ["payments","Payments","/pulse/admin/payments"],["reports","Reports","/pulse/admin/reports"],
 ["disputes","Disputes","/pulse/admin/disputes"],["audit","Audit logs","/pulse/admin/audit-logs"]];
function viewAdmin(){
  if(!signedIn())return needLogin("Admin");
  const tab=ADMIN_TABS.find(t=>t[0]===state.adminTab)||ADMIN_TABS[0];
  load("admin:"+tab[0],tab[2]);
  const tabs=`<div class="sortbar tabs-scroll">${ADMIN_TABS.map(t=>`<button class="${state.adminTab===t[0]?"active":""}" data-admin-tab="${t[0]}">${t[1]}</button>`).join("")}</div>`;
  const gate=cacheView("admin:"+tab[0],"Loading "+tab[1].toLowerCase()+". Admin account required.");
  if(gate)return head("Admin","Platform control","Moderation, verification, payouts and disputes.")+tabs+gate;
  const rows=asList(state.cache["admin:"+tab[0]]?.[tab[0]]||state.cache["admin:"+tab[0]]);
  const body=rows.length?rows.map(r=>adminRow(tab[0],r)).join("")
    :emptyState("Nothing here","No "+tab[1].toLowerCase()+" to show right now.");
  return `${head("Admin","Platform control","Moderation, verification, payouts and disputes.")}${tabs}<div class="list">${body}</div>`;
}
function adminRow(tab,r){
  if(tab==="submissions")return `<div class="row-card"><div class="grow"><h3>${esc(r.title)}</h3>
    <p>${esc(r.business_name||"")} · ${esc(r.contributor||"")} · ${rs(r.reward)} · escrow ${rs(r.escrow_inr)} · ${esc(r.status)}</p>${evidenceLinks(r.evidence)}
    ${r.status==="IN_REVIEW"?`<div class="row-actions"><button class="btn small" data-review="${r.id}:1">Approve</button><button class="btn ghost small" data-review="${r.id}:0">Reject</button></div>`:""}</div></div>`;
  if(tab==="users"){const name=r.name||((r.first_name||"")+" "+(r.last_name||"")).trim()||"Member";
    return `<div class="row-card">${avatar(name,r.avatar_url)}<div class="grow"><h3>${esc(name)}</h3>
    <p class="meta">${esc(r.email||"")} · ${esc(r.role||"USER")} · ${esc(r.status||"ACTIVE")} · joined ${fmtDate(r.created_at)}</p>
    <div class="row-actions"><button class="btn ghost small" data-admin-user="${r.id}" data-current-role="${esc(r.role||"USER")}" data-current-status="${esc(r.status||"ACTIVE")}">Edit role / status</button>
    <button class="btn ghost small" data-user="${r.id}">View profile</button></div></div></div>`}
  if(tab==="businesses")return `<div class="row-card"><div class="grow"><h3>${esc(r.name||r.business_name||"Business")}</h3>
    <p class="meta">${esc(r.owner_name||r.owner_email||"")} · ${esc(r.category||"")} · ${esc(r.city||"")} · verification: ${esc(r.verification_status||r.verify_status||(r.is_verified?"VERIFIED":"PENDING"))}</p>
    ${r.description?`<p>${esc(r.description)}</p>`:""}
    <div class="row-actions"><button class="btn small" data-verify-business="${r.id}:1">Verify</button><button class="btn ghost small" data-verify-business="${r.id}:0">Reject verification</button></div></div></div>`;
  if(tab==="missions")return `<div class="row-card"><div class="grow"><h3>${esc(r.title)}</h3>
    <p class="meta">${esc(r.business_name||r.business||"")} · ${rs(r.reward)} · ${esc(r.status||"")} · ${num(r.slots_filled)}/${num(r.slots)} slots · ${esc(r.location||"")}</p>
    ${r.status!=="CLOSED"?`<div class="row-actions"><button class="btn ghost small" data-admin-close-mission="${r.id}">Close mission</button></div>`:""}</div></div>`;
  if(tab==="payments")return `<div class="row-card"><div class="grow"><h3>${esc(r.description||r.type||"Payment")}</h3>
    <p class="meta">${rs(r.amount??r.amount_inr)} · ${esc(r.status||"")} · ${esc(r.user_name||r.business_name||"")} · ${fmtDate(r.created_at)}${r.reference?" · ref "+esc(r.reference):""}</p></div></div>`;
  if(tab==="reports")return `<div class="row-card"><div class="grow"><h3>${esc(r.target_type||r.targetType||"Report")} report</h3>
    <p>${esc(r.reason||"")}</p><p class="meta">By ${esc(r.reporter_name||r.reporter||"member")} · target ${esc(r.target_id||r.targetId||"")} · ${esc(r.status||"OPEN")} · ${fmtDate(r.created_at)}</p>
    ${r.status!=="RESOLVED"?`<div class="row-actions"><button class="btn small" data-resolve-report="${r.id}:remove">Resolve: action taken</button><button class="btn ghost small" data-resolve-report="${r.id}:dismiss">Dismiss</button></div>`:""}</div></div>`;
  if(tab==="disputes")return `<div class="row-card"><div class="grow"><h3>Dispute on submission ${esc(r.submission_id||"")}</h3>
    <p>${esc(r.reason||"")}</p><p class="meta">Raised by ${esc(r.raised_by_name||r.raised_by||"member")} · ${esc(r.status||"OPEN")} · ${fmtDate(r.created_at)}</p>
    ${evidenceLinks(r.evidence)}
    ${r.status!=="RESOLVED"?`<div class="row-actions"><button class="btn small" data-resolve-dispute="${r.id}:Upheld after review">Uphold dispute</button><button class="btn ghost small" data-resolve-dispute="${r.id}:Rejected after review">Reject dispute</button></div>`:""}</div></div>`;
  return `<div class="row-card"><div class="grow"><h3>${esc(r.action||r.event||"Event")}</h3>
    <p class="meta">${esc(r.actor_name||r.actor||r.admin_name||"")} · ${esc(r.target_type||"")} ${esc(r.target_id||"")} · ${fmtDate(r.created_at)}</p>
    ${r.details?`<p>${esc(typeof r.details==="string"?r.details:JSON.stringify(r.details))}</p>`:""}</div></div>`;
}

/* ---------- Modals: auth, report, dispute, edit, community, analytics ---------- */
function modal(html){$("#modalRoot").innerHTML=`<div class="modal-back" data-close-back><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`}
function closeModal(){$("#modalRoot").innerHTML=""}
function modalHead(eyebrow,title){return `<div class="modal-head"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div><button class="iconbtn" data-close aria-label="Close">${icon("x")}</button></div>`}
function authModal(mode){
  modal(`${modalHead("Grit&Gigs PULSE",mode==="signup"?"Create account":"Welcome back")}
  ${mode==="signup"?`<form class="form" id="signupForm">
    <div class="field"><label>First name</label><input name="firstName" required></div>
    <div class="field"><label>Last name</label><input name="lastName" required></div>
    <div class="field"><label>Email</label><input name="email" type="email" required></div>
    <div class="field"><label>Phone</label><input name="phone" required placeholder="10 digit mobile"></div>
    <div class="field"><label>Password</label><input name="password" type="password" minlength="8" required></div>
    <button class="btn">Create account</button></form><p>Already have an account? <button class="btn ghost small" data-auth="login">Log in</button></p>`
  :`<form class="form" id="loginForm">
    <div class="field"><label>Email</label><input name="email" type="email" required></div>
    <div class="field"><label>Password</label><input name="password" type="password" required></div>
    <button class="btn">Log in</button></form>
    <p><button class="btn ghost small" data-forgot>Forgot password?</button> <a class="btn ghost small" href="/api/auth/google/login">Continue with Google</a></p>
    <p>New here? <button class="btn ghost small" data-auth="signup">Create account</button></p>`}`);
}
function reportModal(targetType,targetId){
  if(!requireAuth())return;
  modal(`${modalHead("Report","Report this "+targetType)}
  <form class="form" id="reportForm" data-target-type="${esc(targetType)}" data-target-id="${esc(targetId)}">
   <div class="field"><label>Reason</label><select name="reason" required>
    <option value="spam">Spam or scam</option><option value="fake">Fake information or evidence</option>
    <option value="abuse">Abuse or harassment</option><option value="unsafe">Unsafe or illegal</option>
    <option value="other">Other</option></select></div>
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
  const c=existing||{};
  modal(`${modalHead(existing?"Edit community":"New community",existing?"Edit community":"Create community")}
  <form class="form" id="communityForm" data-id="${esc(c.id||"")}">
   <div class="field"><label>Community name</label><input name="title" required maxlength="60" value="${esc(c.title||"")}" placeholder="Example: Chennai Food Prices"></div>
   ${existing?"":`<div class="field"><label>Handle (r/...)</label><input name="slug" required maxlength="40" pattern="[a-z0-9_]+" placeholder="chennaifood"></div>`}
   <div class="field"><label>Category</label><input name="category" value="${esc(c.category||"")}" placeholder="City, skills, students..."></div>
   <div class="field"><label>Description</label><textarea name="description" rows="3" placeholder="What is this community for?">${esc(c.description||"")}</textarea></div>
   <button class="btn">${existing?"Save changes":"Create community"}</button></form>`);
}
function editCampaignModal(c){
  modal(`${modalHead("Campaign","Edit campaign")}
  <form class="form" id="editCampaignForm" data-id="${c.id}">
   <div class="field"><label>Campaign title</label><input name="title" required value="${esc(c.name||c.title||"")}"></div>
   <div class="field"><label>Instructions</label><textarea name="description" rows="3">${esc(c.description||"")}</textarea></div>
   <div class="field"><label>Location</label><input name="location" value="${esc(c.location||"Online")}"></div>
   <div class="field"><label>Contributors needed</label><input name="slots" type="number" min="1" value="${esc(c.slots||"")}"></div>
   <button class="btn">Save changes</button></form>
  <p style="color:var(--muted)">Reward and paid budget cannot change after payment. Close the campaign to refund unused escrow.</p>`);
}
async function analyticsModal(id){
  modal(`${modalHead("Campaign analytics","Loading analytics")}<p style="color:var(--muted)">Fetching real campaign numbers.</p>`);
  try{
    const a=await api(`/pulse/campaigns/${id}/analytics`);
    const rows=Object.entries(a||{}).filter(([,v])=>["string","number"].includes(typeof v));
    modal(`${modalHead("Campaign analytics",a.title||a.name||"Campaign")}
    <div class="stats-grid">${rows.length?rows.map(([k,v])=>`<div class="stat"><span>${esc(k.replace(/_/g," "))}</span><strong>${typeof v==="number"?num(v):esc(v)}</strong></div>`).join("")
      :`<p>No analytics yet. Numbers appear after contributors submit evidence.</p>`}</div>
    <div class="row-actions" style="margin-top:16px"><button class="btn ghost small" data-campaign-csv="${id}">${icon("download")} Download CSV report</button></div>`);
  }catch(e){modal(`${modalHead("Campaign analytics","Could not load")}<p>${esc(e.message)}</p><button class="btn" data-close>Close</button>`)}
}
function adminUserModal(id,role,status){
  modal(`${modalHead("Admin","Edit user")}
  <form class="form" id="adminUserForm" data-id="${id}">
   <div class="field"><label>Role</label><select name="role">${["USER","MODERATOR","ADMIN"].map(r=>`<option ${r===role?"selected":""}>${r}</option>`).join("")}</select></div>
   <div class="field"><label>Status</label><select name="status">${["ACTIVE","SUSPENDED","BANNED"].map(s=>`<option ${s===status?"selected":""}>${s}</option>`).join("")}</select></div>
   <button class="btn">Save user</button></form>`);
}
function messageModal(userId){
  if(!requireAuth())return;
  modal(`${modalHead("Message","Send message")}
  <form class="form" data-msg-to="${userId}"><div class="field"><textarea name="body" required rows="3" placeholder="Write a message"></textarea></div>
  <button class="btn">Send</button></form>`);
}

/* ---------- Shell: nav, right rail, badges ---------- */
const nav=[["home","Home","home"],["explore","Explore","compass"],["communities","Communities","users"],
 ["earn","Earn (Missions)","zap"],["wallet","Wallet","wallet"],["gritscore","GritScore","chart"],
 ["messages","Messages","message"],["notifications","Notifications","bell"],["saved","Saved","bookmark"]];
const navMore=[["ask","Ask","help"],["mymissions","My missions","check"],["leaderboard","Leaderboard","trophy"],
 ["business","Business","briefcase"],["profile","Profile","user"],["settings","Settings","settings"]];
const bottom=[["home","Home","home"],["explore","Explore","compass"],["create","Create","plus"],["earn","Earn","zap"],["profile","Profile","user"]];
const views={home:viewHome,explore:viewExplore,communities:viewCommunities,ask:viewAsk,create:viewCreate,earn:viewEarn,
 wallet:viewWallet,gritscore:viewScore,profile:viewProfile,userprofile:viewUserProfile,saved:viewSaved,
 mymissions:viewMyMissions,leaderboard:viewLeaderboard,business:viewBusiness,messages:viewMessages,
 notifications:viewNotifications,settings:viewSettings,admin:viewAdmin};
function badgeHtml(n){return Number(n)>0?`<span class="badge nav-badge">${num(n)}</span>`:""}
function renderRight(){
  const rail=$("#rightRail");if(!rail)return;
  const comms=asList(state.explore?.communities).length?asList(state.explore.communities):state.communities;
  const miss=asList(state.explore?.missions).length?asList(state.explore.missions):state.missions;
  const leaders=state.leaderboard;
  const me=state.me,u=me?.user||me||{};
  const name=u.name||((u.first_name||"")+" "+(u.last_name||"")).trim();
  const score=typeof me?.gritScore==="number"?me.gritScore:me?.gritScore?.score;
  const stats=me?.gritScore?.stats||{};
  const earnings=me?.wallet?.totalEarned??me?.totalEarned;
  const profileCard=signedIn()&&me?`<section class="profile-card">
   <div class="pc-head">${avatar(name||"Member",u.avatar_url||u.profile_photo||u.avatar,"lg")}
    <div class="grow"><strong>${esc(name||"Member")}${u.is_verified||u.verified?` <span class="verified">${icon("check")}</span>`:""}</strong>
    <span>${u.email?"@"+esc(String(u.email).split("@")[0]):esc(u.city||"PULSE contributor")}</span></div></div>
   <button class="pc-score" data-go="gritscore"><span class="shield-badge">${icon("shield")}</span>
    <span class="grow"><small>GritScore</small><strong>${score===undefined||score===null?"—":num(score)}</strong></span><span class="am-chev">&rsaquo;</span></button>
   <div class="pc-stats"><div><span>Missions</span><strong>${num(stats.approved)}</strong></div>
    <div><span>Approved</span><strong>${num(stats.approved)}</strong></div>
    <div><span>Earnings</span><strong>${earnings===undefined?"—":rs(earnings)}</strong></div></div>
   <button class="btn pc-btn" data-go="profile">View Profile</button></section>`
  :`<section class="profile-card"><div class="pc-head">${avatar("PULSE",null,"lg")}<div class="grow"><strong>Grit&amp;Gigs PULSE</strong><span>Know more. Do more. Earn more.</span></div></div>
   <p class="pc-note">Log in to see your real GritScore, missions and earnings here.</p>
   <button class="btn pc-btn" data-auth="login">Log in</button>
   <button class="btn soft pc-btn" data-auth="signup">Create free account</button></section>`;
  rail.innerHTML=`${profileCard}
  <section class="mini-card opp-card"><h3>Today's Opportunities</h3>
   ${miss.length?miss.slice(0,3).map(raw=>{const m=raw.desc!==undefined?raw:normMission(raw);return `<button class="opp" data-mission="${m.id}"><span class="opp-icon">${icon("briefcase")}</span>
     <span class="grow"><strong>${esc(m.title)}</strong><span>${esc(m.place)} &middot; ${rs(m.reward)}</span></span><span class="am-chev">&rsaquo;</span></button>`}).join("")
     :`<p>No live missions right now.</p>`}</section>
  <section class="mini-card"><h3>Suggested communities</h3>
   ${comms.length?comms.slice(0,4).map(c=>`<div class="suggest">${avatar(c.title,c.avatar_url,"sm")}
     <div class="grow"><strong>${esc(c.name)}</strong><span>${num(c.members??c.member_count)} members</span></div>
     ${signedIn()?`<button class="linkbtn" data-join="${esc(c.slug)}">${state.joined.includes(c.slug)?"Joined":"Join"}</button>`:`<button class="linkbtn" data-community="${esc(c.slug)}">Open</button>`}</div>`).join("")
     :`<p>No communities yet. <button class="linkbtn" data-go="communities">Create the first</button></p>`}</section>
  <section class="mini-card"><h3>Leaderboard</h3>
   ${leaders.length?leaders.slice(0,3).map((x,i)=>{const n=x.name||((x.first_name||"")+" "+(x.last_name||"")).trim()||"Member";
     return `<div class="suggest">${avatar(n,x.avatar_url,"sm")}<div class="grow"><strong><button class="namelink" data-user="${x.id}">${esc(n)}</button></strong><span>Rank ${i+1}</span></div><strong>${num(x.gritScore??x.grit_score)}</strong></div>`}).join("")
     :`<p>No ranked contributors yet.</p>`}
   <button class="linkbtn" data-go="leaderboard">See full leaderboard</button></section>`;
}
function renderChrome(){
  $$("[data-icon]").forEach(e=>e.innerHTML=icon(e.dataset.icon));
  $$("[data-iconbtn]").forEach(e=>{const b=e.dataset.badge;e.innerHTML=icon(e.dataset.iconbtn)+(b?badgeHtml(state.unread[b]):"")});
  const isAdmin=state.me?.user?.role==="ADMIN";
  const more=isAdmin?[...navMore,["admin","Admin","shield"]]:navMore;
  const navBtn=n=>`<button class="navitem ${state.view===n[0]?"active":""}" data-go="${n[0]}">${icon(n[2])}${n[1]}${
    n[0]==="messages"?badgeHtml(state.unread.messages):n[0]==="notifications"?badgeHtml(state.unread.notifications):""}</button>`;
  $("#sideNav").innerHTML=nav.map(navBtn).join("")+`<div class="nav-more-label">More</div>`+more.map(navBtn).join("");
  $("#bottomNav").innerHTML=bottom.map(n=>`<button class="${state.view===n[0]?"active":""}" data-go="${n[0]}">${icon(n[2])}${n[1]}</button>`).join("");
  const scoreEl=$("#railScore"),walletEl=$("#railWallet"),meterEl=$("#railMeter"),ctaEl=$("#railAuth");
  if(state.me){
    if(scoreEl)scoreEl.textContent=num(state.me.gritScore?.score);
    if(walletEl)walletEl.textContent=rs(state.me.wallet?.balance);
    if(meterEl)meterEl.style.width=Math.min(100,Math.max(0,(Number(state.me.gritScore?.score||0)/900)*100))+"%";
    if(ctaEl)ctaEl.innerHTML="";
  }else{
    if(scoreEl)scoreEl.textContent="—";if(walletEl)walletEl.textContent="—";if(meterEl)meterEl.style.width="0%";
    if(ctaEl)ctaEl.innerHTML=signedIn()?"":`<button class="btn small" data-auth="login">Log in</button>`;
  }
  const topAvatar=$("#topAvatar");
  if(topAvatar){
    const u=state.me?.user;
    const av=u?.avatar_url||u?.profile_photo||state.me?.avatar;topAvatar.innerHTML=av?`<img src="${esc(av)}" alt="">`:esc(((u?.first_name||state.me?.name||"P")[0]||"P").toUpperCase());
  }
  const loginBtn=$("#topLogin");
  if(loginBtn)loginBtn.hidden=signedIn();
}
function render(){
  renderChrome();
  $("#app").innerHTML=(views[state.view]||viewHome)();
  renderRight();
}
function go(v){
  state.view=v;
  if(v!=="home")state.community=null;
  if(v!=="messages")state.thread=null;
  render();window.scrollTo({top:0,behavior:"smooth"});
  if(v==="earn"&&!state.missionsLoaded)loadMissions();
  if(v==="explore")loadExplore();
  if(v==="leaderboard")load("leaderboard","/pulse/leaderboard");
}

/* ---------- Bootstrap: real public data, signed in or out ---------- */
function applyBootstrap(d){
  if(!d)return;
  if(Array.isArray(d.communities))state.communities=d.communities.map(c=>({
    id:c.id,slug:c.slug||String(c.name||"").replace(/^r\//,""),name:c.name||("r/"+c.slug),title:c.title||c.name||c.slug,
    members:c.members??c.member_count??0,description:c.description||"",category:c.category||"",
    avatar_url:c.avatar_url||null,owner_id:c.owner_id||c.created_by||null}));
  if(Array.isArray(d.posts)){state.posts=d.posts;state.feed.loaded=true;state.feed.offset=d.posts.length;
    state.feed.hasMore=d.hasMore??d.has_more??false;state.feed.nextCursor=d.nextCursor??d.next_cursor??null}
  if(Array.isArray(d.missions))state.missions=d.missions.map(normMission);
  if(Array.isArray(d.leaderboard))state.leaderboard=d.leaderboard;
  if(d.explore)state.explore=d.explore;
  if(d.me){state.me=d.me;state.joined=Array.isArray(d.me.joined)?d.me.joined:(d.me.user?.joined||state.joined)}
  const unread=d.unread||d.unreadCounts||d.counts||{};
  state.unread={notifications:Number(unread.notifications??d.unread_notifications??0),
                messages:Number(unread.messages??d.unread_messages??0)};
}
async function bootstrap(){
  try{applyBootstrap(await api("/pulse/bootstrap"))}
  catch(e){state.feed.error="PULSE could not load: "+e.message;state.feed.loaded=true}
  render();
  loadExplore();
  if(signedIn()&&!state.me)load("me","/pulse/me");
  if(!state.leaderboard.length)load("leaderboard","/pulse/leaderboard");
  /* Fresh paginated feed replaces bootstrap slice when the endpoint answers. */
  loadFeed(true);
}

/* ---------- Actions: API first, UI updates only on success ---------- */
async function refreshMe(){invalidate("me");load("me","/pulse/me",true)}
document.addEventListener("click",async e=>{
  if(e.target.matches("[data-close-back]")){closeModal();return}
  const menuBtn=e.target.closest("[data-menu]");
  if(!menuBtn)$$(".menu").forEach(m=>m.hidden=true);
  const t=e.target.closest("[data-go],[data-auth],[data-close],[data-join],[data-leave-community],[data-like],[data-save],[data-vote],[data-poll-vote],[data-sort],[data-community],[data-user],[data-follow],[data-mission],[data-accept],[data-share],[data-share-score],[data-toggle-comments],[data-reload-comments],[data-open-post],[data-load-more],[data-menu],[data-edit-post],[data-delete-post],[data-report],[data-create-community],[data-edit-community],[data-delete-community],[data-message-user],[data-thread],[data-close-thread],[data-notif],[data-notif-read],[data-submit-mission],[data-dispute],[data-evidence],[data-biz-tab],[data-admin-tab],[data-pay-campaign],[data-pay-wallet],[data-review],[data-edit-campaign],[data-close-campaign],[data-campaign-analytics],[data-campaign-csv],[data-remove-team],[data-subscription],[data-admin-user],[data-verify-business],[data-admin-close-mission],[data-resolve-report],[data-resolve-dispute],[data-clear-mission-filter],[data-mission-cat],[data-retry],[data-logout],[data-forgot]");
  if(!t)return;
  const d=t.dataset;
  try{
    if(d.go)go(d.go);
    else if(d.auth)authModal(d.auth);
    else if(t.hasAttribute("data-close"))closeModal();
    else if(d.menu){const m=$("#menu-"+CSS.escape(d.menu));if(m)m.hidden=!m.hidden}
    else if(d.sort){state.sort=d.sort;state.feed.nextCursor=null;state.feed.offset=0;render();loadFeed(true)}
    else if(d.community){state.community=d.community;state.view="home";state.feed.nextCursor=null;render();window.scrollTo({top:0});loadFeed(true)}
    else if(d.user){state.profileUser=d.user;state.view="userprofile";render();window.scrollTo({top:0})}
    else if(d.openPost){go("home");setTimeout(()=>{const el=document.querySelector(`[data-post="${CSS.escape(d.openPost)}"]`);if(el)el.scrollIntoView({behavior:"smooth",block:"center"})},80)}
    else if(t.hasAttribute("data-load-more"))await loadFeed(false);
    else if(d.toggleComments){
      const id=d.toggleComments;state.openComments[id]=!state.openComments[id];render();
      if(state.openComments[id]&&state.comments[id]===undefined)fetchComments(id);
    }
    else if(d.reloadComments){delete state.comments[d.reloadComments];render();fetchComments(d.reloadComments)}
    else if(d.share){
      const url=location.href.split("#")[0]+"#post-"+d.share;
      if(navigator.share)await navigator.share({title:"Grit&Gigs PULSE",url}).catch(()=>{});
      else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Link copied")}
    }
    else if(t.hasAttribute("data-share-score")){
      const url=location.href.split("#")[0]+"#gritscore-"+(myId()||"");
      if(navigator.share)await navigator.share({title:"My GritScore proof",url}).catch(()=>{});
      else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Proof card link copied")}
    }
    else if(d.bizTab){state.bizTab=d.bizTab;render()}
    else if(d.adminTab){state.adminTab=d.adminTab;render()}
    else if(d.thread){state.thread=d.thread;render();window.scrollTo({top:0})}
    else if(t.hasAttribute("data-close-thread")){state.thread=null;invalidate("messages");render()}
    else if(d.notif){try{openNotification(JSON.parse(d.notif))}catch(err){toast("Could not open that notification")}}
    else if(d.mission)missionModal(d.mission);
    else if(d.submitMission)evidenceModal(d.submitMission);
    else if(d.messageUser)messageModal(d.messageUser);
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
    else if(t.hasAttribute("data-forgot")){
      const email=prompt("Enter your account email for a password reset link");
      if(email){await post("/auth/forgot-password",{email}).catch(()=>{});toast("If that email exists, a reset link has been sent")}
    }
    else if(t.hasAttribute("data-logout")){
      await post("/auth/logout",{refreshToken:localStorage.getItem("se_refresh")}).catch(()=>{});
      localStorage.removeItem("se_token");localStorage.removeItem("se_refresh");location.reload();
    }
    /* --- writes below: server first --- */
    else if(d.join){
      if(!requireAuth())return;
      const joined=state.joined.includes(d.join);
      await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(d.join)}/join`,{}));
      state.joined=joined?state.joined.filter(x=>x!==d.join):[...state.joined,d.join];
      const c=state.communities.find(x=>x.slug===d.join);
      if(c)c.members=Number(c.members||0)+(joined?-1:1);
      render();toast(joined?"Left community":"Community joined");
    }
    else if(d.leaveCommunity){
      if(!confirm("Leave this community?"))return;
      await busy(t,()=>post(`/pulse/communities/${encodeURIComponent(d.leaveCommunity)}/leave`,{}));
      const c=state.communities.find(x=>String(x.id||x.slug)===String(d.leaveCommunity));
      if(c)state.joined=state.joined.filter(x=>x!==c.slug);
      render();toast("Left community");
    }
    else if(d.deleteCommunity){
      if(!confirm("Delete this community? This cannot be undone."))return;
      await busy(t,()=>api(`/pulse/communities/${encodeURIComponent(d.deleteCommunity)}`,{method:"DELETE"}));
      state.communities=state.communities.filter(x=>String(x.id||x.slug)!==String(d.deleteCommunity));
      state.community=null;go("communities");toast("Community deleted");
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
      if(p){p.my_poll_vote=Number(idx);
        if(r?.poll_votes)p.poll_votes=r.poll_votes;
        if(r?.pollVotes)p.poll_votes=r.pollVotes;
        if(r?.options&&(p.poll_options||p.pollOptions))p.poll_options=r.options;
        if(!r?.poll_votes&&!r?.pollVotes&&Array.isArray(p.poll_votes))p.poll_votes[Number(idx)]=Number(p.poll_votes[Number(idx)]||0)+1;
      }
      render();toast("Vote counted");
    }
    else if(d.save){
      if(!requireAuth())return;
      const p=findPost(d.save);
      const r=await busy(t,()=>post(`/pulse/posts/${d.save}/save`,{}));
      if(p)p.saved_by_me=r?.saved??!p.saved_by_me;
      invalidate("saved");render();toast(p&&p.saved_by_me?"Saved to your profile":"Removed from saved");
    }
    else if(d.follow){
      if(!requireAuth())return;
      const r=await busy(t,()=>post(`/pulse/users/${d.follow}/follow`,{}));
      const following=r?.following??r?.is_following;
      if(state.cache["user:"+d.follow]){const u=state.cache["user:"+d.follow].user||state.cache["user:"+d.follow];u.is_following=following??!u.is_following;
        if(r?.followers_count!==undefined)u.followers_count=r.followers_count}
      state.leaderboard.forEach(x=>{if(String(x.id)===String(d.follow))x.is_following=following??!x.is_following});
      render();toast(following===false?"Unfollowed":"Following");
    }
    else if(d.deletePost){
      if(!confirm("Delete this post? This cannot be undone."))return;
      await busy(t,()=>api(`/pulse/posts/${d.deletePost}`,{method:"DELETE"}));
      state.posts=state.posts.filter(p=>String(p.id)!==String(d.deletePost));invalidate("saved");
      render();toast("Post deleted");
    }
    else if(d.accept){
      if(!requireAuth())return;
      await busy(t,()=>post(`/pulse/missions/${d.accept}/accept`,{}));
      closeModal();invalidate("myMissions");toast("Mission accepted");go("mymissions");
    }
    else if(t.hasAttribute("data-notif-read")){
      await busy(t,()=>post("/pulse/notifications/read",{}));
      state.unread.notifications=0;invalidate("notifications");render();toast("All notifications marked read");
    }
    else if(d.evidence)await openAuthed(d.evidence);
    else if(d.payCampaign)await payCampaign(d.payCampaign);
    else if(d.payWallet)await payCampaign(d.payWallet,"wallet");
    else if(d.review){
      const[id,v]=d.review.split(":");
      await busy(t,()=>post(`/pulse/submissions/${id}/review`,{approve:v==="1"}));
      invalidate("bizSubs","campaigns","admin:submissions","myMissions","me");
      render();toast(v==="1"?"Approved, wallet credited":"Rejected");
    }
    else if(d.closeCampaign){
      if(!confirm("Close this campaign? Unused escrow will be refunded as the server calculates."))return;
      const r=await busy(t,()=>post(`/pulse/campaigns/${d.closeCampaign}/close`,{}));
      invalidate("campaigns","bizBilling","me");render();
      toast(r?.refunded!==undefined?`Campaign closed. Refunded ${rs(r.refunded)}`:"Campaign closed");
    }
    else if(d.campaignCsv)await busy(t,()=>downloadCsv(`/pulse/campaigns/${d.campaignCsv}/report.csv`,"pulse-campaign-report.csv"));
    else if(d.removeTeam){
      if(!confirm("Remove this team member?"))return;
      await busy(t,()=>api(`/pulse/business/team/${d.removeTeam}`,{method:"DELETE"}));
      invalidate("bizTeam");render();toast("Team member removed");
    }
    else if(d.subscription){
      const r=await busy(t,()=>post("/pulse/business/subscription",{plan:d.subscription}));
      invalidate("bizBilling");render();
      toast(r?.message||("Plan updated to "+d.subscription));
    }
    else if(d.verifyBusiness){
      const[id,v]=d.verifyBusiness.split(":");
      await busy(t,()=>post(`/pulse/admin/businesses/${id}/verify`,{status:v==="1"?"VERIFIED":"REJECTED"}));
      invalidate("admin:businesses");render();toast(v==="1"?"Business verified":"Verification rejected");
    }
    else if(d.adminCloseMission){
      if(!confirm("Close this mission?"))return;
      await busy(t,()=>post(`/pulse/admin/missions/${d.adminCloseMission}/close`,{}));
      invalidate("admin:missions");render();toast("Mission closed");
    }
    else if(d.resolveReport){
      const[id,resolution]=d.resolveReport.split(/:(.+)/);
      await busy(t,()=>post(`/pulse/admin/reports/${id}/resolve`,{action:resolution}));
      invalidate("admin:reports");render();toast("Report resolved");
    }
    else if(d.resolveDispute){
      const[id,resolution]=d.resolveDispute.split(/:(.+)/);
      await busy(t,()=>post(`/pulse/admin/disputes/${id}/resolve`,{resolution}));
      invalidate("admin:disputes","admin:submissions");render();toast("Dispute resolved");
    }
  }catch(err){toast(err.message||"Something went wrong")}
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
document.addEventListener("change",async e=>{
  const input=e.target.closest("[data-avatar-upload]");if(!input||!input.files?.length)return;
  try{
    toast("Uploading photo...");
    const d=await uploadFile(input.files[0],"/pulse/me/avatar","avatar").catch(()=>uploadFile(input.files[0],"/pulse/me/avatar","file"));
    if(state.me?.user)state.me.user.avatar_url=typeof d==="string"?d:state.me.user.avatar_url;
    invalidate("me");render();toast("Profile photo updated");
  }catch(err){toast(err.message)}
});

/* ---------- Forms: one write each, server response drives the UI ---------- */
document.addEventListener("submit",async e=>{
  const f=e.target;const d=new FormData(f);
  const btn=f.querySelector("button[type=submit],button:not([type])");
  const run=async fn=>{e.preventDefault();try{await busy(btn,fn)}catch(err){toast(err.message||"Something went wrong")}};
  if(f.id==="loginForm")return run(async()=>{
    const r=await post("/auth/login",{email:d.get("email"),password:d.get("password")});
    localStorage.setItem("se_token",r.accessToken);if(r.refreshToken)localStorage.setItem("se_refresh",r.refreshToken);
    closeModal();toast("Welcome back");location.reload();
  });
  if(f.id==="signupForm")return run(async()=>{
    const r=await post("/auth/register",{firstName:d.get("firstName"),lastName:d.get("lastName"),email:d.get("email"),phone:d.get("phone"),password:d.get("password")});
    modal(`${modalHead("Verify email","Enter the code")}
     <p style="color:var(--muted)">We sent a 6 digit code to ${esc(r.email)}.</p>
     <form class="form" id="otpForm" data-email="${esc(r.email)}" data-token="${esc(r.signupToken||"")}">
     <div class="field"><label>Code</label><input name="otp" inputmode="numeric" required></div>
     <button class="btn">Verify and enter PULSE</button></form>`);
  });
  if(f.id==="otpForm")return run(async()=>{
    const v=await post("/auth/verify-signup",{email:f.dataset.email,otp:d.get("otp"),signupToken:f.dataset.token});
    localStorage.setItem("se_token",v.accessToken);if(v.refreshToken)localStorage.setItem("se_refresh",v.refreshToken);
    closeModal();toast("Account ready");location.reload();
  });
  if(f.dataset.commentForm)return run(async()=>{
    if(!requireAuth())return;
    const id=f.dataset.commentForm,text=String(d.get("text")||"").trim();if(!text)return;
    const c=await post(`/pulse/posts/${id}/comments`,{content:text});
    state.openComments[id]=true;
    if(state.comments[id]===undefined||state.comments[id]===null)await fetchComments(id);
    else{state.comments[id]=[...state.comments[id],c?.comment||c||{content:text,author_name:state.me?.user?.first_name,created_at:new Date().toISOString()}];
      const p=findPost(id);if(p)p.comment_count=Number(p.comment_count||0)+1;render()}
    toast("Comment posted");
  });
  if(f.id==="createForm"||f.id==="askForm")return run(async()=>{
    if(!requireAuth())return;
    let media=[];
    const files=f.querySelector('input[name="mediaFiles"]')?.files;
    if(files&&files.length){toast("Uploading media...");for(const file of files)media.push({url:await uploadFile(file),type:file.type.startsWith("video")?"video":"image"})}
    const pollOptions=String(d.get("pollOptions")||"").split("\n").map(s=>s.trim()).filter(Boolean);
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
    const payload={title:d.get("title"),category:d.get("category")||undefined,description:d.get("description")||""};
    if(f.dataset.id){
      await api(`/pulse/communities/${encodeURIComponent(f.dataset.id)}`,{method:"PATCH",body:JSON.stringify(payload)});
      toast("Community updated");
    }else{
      payload.slug=String(d.get("slug")||"").trim().toLowerCase();payload.name="r/"+payload.slug;
      const created=await post("/pulse/communities",payload);
      const c=created?.community||created;
      if(c&&(c.slug||payload.slug))state.communities=[{id:c.id,slug:c.slug||payload.slug,name:c.name||payload.name,
        title:c.title||payload.title,members:c.members??1,description:c.description||payload.description,category:c.category||payload.category||""},...state.communities];
      state.joined=[...new Set([...state.joined,payload.slug])];
      toast("Community created");
    }
    closeModal();bootstrap();
  });
  if(f.id==="reportForm")return run(async()=>{
    await post("/pulse/reports",{targetType:f.dataset.targetType,targetId:f.dataset.targetId,
      reason:d.get("reason"),details:d.get("details")||undefined});
    closeModal();toast("Report sent to moderators");
  });
  if(f.id==="disputeForm")return run(async()=>{
    await post("/pulse/disputes",{submissionId:f.dataset.submission,reason:d.get("reason")});
    closeModal();invalidate("myMissions");toast("Dispute submitted. The PULSE team will review it.");
  });
  if(f.id==="missionFilterForm")return run(async()=>{
    state.missionFilter={q:String(d.get("q")||"").trim(),category:String(d.get("category")||"").trim(),
      minReward:String(d.get("minReward")||""),sort:String(d.get("sort")||"")};
    await loadMissions();
  });
  if(f.id==="evidenceForm")return run(async()=>{
    const chosen=f.querySelector('input[name="files"]')?.files;let files=[];
    if(chosen&&chosen.length){toast("Uploading evidence...");for(const file of chosen)files.push(await uploadFile(file,"/pulse/uploads?purpose=evidence"))}
    await post(`/pulse/missions/${f.dataset.id}/submit`,{summary:d.get("summary"),link:d.get("link")||null,files});
    closeModal();invalidate("myMissions");toast("Evidence submitted for review");go("mymissions");
  });
  if(f.id==="withdrawForm")return run(async()=>{
    await post("/pulse/wallet/withdraw",{amount:Number(d.get("amount")),upiId:d.get("upi")});
    invalidate("me");render();toast("Withdrawal requested");
  });
  if(f.id==="campaignForm")return run(async()=>{
    const r=await post("/pulse/campaigns",{title:d.get("title"),description:d.get("desc"),category:d.get("category")||undefined,
      reward:Number(d.get("reward")),slots:Number(d.get("slots")||1),location:d.get("location")||"Online",business:d.get("business")||undefined});
    invalidate("campaigns");render();toast("Campaign created, complete payment to publish");
    if(r.campaignId||r.id)payCampaign(r.campaignId||r.id);
  });
  if(f.id==="editCampaignForm")return run(async()=>{
    await api(`/pulse/campaigns/${f.dataset.id}`,{method:"PATCH",body:JSON.stringify({
      title:d.get("title"),description:d.get("description"),location:d.get("location"),slots:Number(d.get("slots"))||undefined})});
    closeModal();invalidate("campaigns");render();toast("Campaign updated");
  });
  if(f.id==="bizProfileForm")return run(async()=>{
    const payload={name:d.get("name"),category:d.get("category")||undefined,website:d.get("website")||undefined,
      city:d.get("city")||undefined,gstin:d.get("gstin")||undefined,description:d.get("description")||""};
    try{await api("/pulse/business/profile",{method:"PATCH",body:JSON.stringify(payload)})}
    catch(err){await post("/pulse/business/profile",payload)}
    invalidate("bizProfile");render();toast("Business profile saved");
  });
  if(f.id==="teamForm")return run(async()=>{
    await post("/pulse/business/team",{email:d.get("email"),role:d.get("role")});
    invalidate("bizTeam");render();toast("Team member added");
  });
  if(f.id==="profileForm")return run(async()=>{
    await api("/pulse/me/profile",{method:"PUT",body:JSON.stringify({firstName:d.get("firstName"),lastName:d.get("lastName"),city:d.get("city"),bio:d.get("bio")})});
    invalidate("me");render();toast("Profile saved");
  });
  if(f.id==="prefsForm")return run(async()=>{
    await api("/pulse/me/settings",{method:"PUT",body:JSON.stringify({notifyMissions:!!d.get("notifyMissions"),
      notifyMessages:!!d.get("notifyMessages"),publicProfile:!!d.get("publicProfile"),theme:"light"})});
    invalidate("me");toast("Preferences saved");
  });
  if(f.id==="adminUserForm")return run(async()=>{
    await api(`/pulse/admin/users/${f.dataset.id}`,{method:"PATCH",body:JSON.stringify({role:d.get("role"),suspended:d.get("status")==="SUSPENDED"})});
    closeModal();invalidate("admin:users");render();toast("User updated");
  });
  if(f.dataset.msgTo)return run(async()=>{
    if(!requireAuth())return;
    await post("/pulse/messages",{recipientId:f.dataset.msgTo,body:d.get("body")});
    closeModal();invalidate("messages","thread:"+f.dataset.msgTo);
    state.thread=f.dataset.msgTo;state.unread.messages=Math.max(0,state.unread.messages);
    go("messages");toast("Message sent");
  });
});

/* ---------- Search: real results ---------- */
let searchTimer=null;
document.addEventListener("input",e=>{
  if(e.target.id!=="globalSearch")return;
  const q=e.target.value.trim();clearTimeout(searchTimer);
  if(q.length<2){if(state.view==="search")go("home");return}
  searchTimer=setTimeout(async()=>{
    try{
      const r=await api("/pulse/search?q="+encodeURIComponent(q));
      state.view="search";
      const users=asList(r.users),comms=asList(r.communities),miss=asList(r.missions),posts=asList(r.posts);
      renderChrome();renderRight();
      $("#app").innerHTML=`${head("Search","Results for "+q,"People, communities, missions and posts from the real platform.")}
      <div class="list">
      ${users.map(userRow).join("")}
      ${comms.map(c=>communityRow({slug:c.slug,name:c.name||("r/"+c.slug),title:c.title||c.name,description:c.description||"",members:c.members??c.member_count})).join("")}
      ${miss.map(m=>missionCard(normMission(m))).join("")}
      ${posts.map(p=>`<div class="row-card"><div class="grow"><h3>${esc(p.title)}</h3><p class="meta">r/${esc(String(p.community||"").replace(/^r\//,""))} · ${timeAgo(p.created_at)}</p></div>
        <button class="btn soft small" data-open-post="${p.id}">Open</button></div>`).join("")}
      ${(!users.length&&!comms.length&&!miss.length&&!posts.length)?emptyState("No results","Nothing matched that search yet."):""}
      </div>`;
    }catch(err){toast("Search failed: "+err.message)}
  },350);
});

/* ---------- Init ---------- */
render();
bootstrap();
