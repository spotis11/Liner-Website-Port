"use strict";(()=>{var S="2.4.0",ne="/liner/version.json",ae="/liner/fan/changelog.json",ie="liner-shell-v8",W="liner_update_applied",G="liner_whats_new_ack";var g=t=>t.trim().replace(/^[vV]/,""),T=t=>t>=1048576?`${(t/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(t/1024))} KB`,R="",K="",f=!1,z=null,m=!1,p=null,k=null,L=null;try{localStorage.removeItem("liner_boot_splash_v1")}catch{}function oe(t){try{let e=new URL(t,location.origin);return e.origin!==location.origin||!e.pathname.startsWith("/liner/")||e.pathname.includes("..")?null:e.pathname}catch{return null}}async function re(){try{let t=await fetch(ne,{cache:"no-store"});if(!t.ok)return null;let e=await t.json();return e&&typeof e.version=="string"?e:null}catch{return null}}async function $(){if(z)return z;try{let t=await fetch(ae,{cache:"no-store"});if(t.ok){let e=await t.json();if(Array.isArray(e)&&e.length)return z=e,e}}catch{}return[]}function P(t,e){let i=g(e);return t.find(a=>g(a.version)===i)??null}function se(t){return S?g(t.version)!==g(S):!1}var le='<svg viewBox="0 0 45 35" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z" fill="white"/></svg>';function n(t,e={},...i){let a=document.createElement(t);for(let[o,s]of Object.entries(e))o==="textContent"||o==="innerHTML"?a[o]=s:a.setAttribute(o,s);for(let o of i)a.append(o);return a}var de=`
#liner-upd { position:fixed; inset:0; z-index:2147483600; overflow-y:auto;
  font-family:Montserrat,Inter,system-ui,sans-serif; color:#fff;
  background:#0a0a12; }
.lu-glow, .lu-glow::before, .lu-glow::after { content:""; position:fixed; border-radius:999px; filter:blur(90px); pointer-events:none; }
.lu-glow { top:-18%; left:-12%; width:62vw; height:52vh; background:rgba(88,58,208,.5); }
.lu-glow::before { top:auto; bottom:-22%; right:-14%; left:auto; width:58vw; height:56vh; background:rgba(232,110,58,.34); }
.lu-glow::after { top:26%; right:8%; left:auto; width:34vw; height:34vh; background:rgba(226,74,134,.22); }
.lu-wrap { position:relative; min-height:100%; display:flex; flex-direction:column; align-items:center;
  justify-content:center; gap:18px; padding:34px 16px 40px; box-sizing:border-box; }
.lu-hero { display:flex; flex-direction:column; align-items:center; gap:10px; animation:lu-fade .5s ease-out both; }
.lu-hero svg { width:96px; height:auto; filter:drop-shadow(0 8px 30px rgba(140,120,255,.45)); animation:lu-logo .6s cubic-bezier(.2,.8,.2,1) both; }
.lu-name { font-size:30px; font-weight:800; letter-spacing:.01em; }
.lu-sub { font-size:12px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:rgba(255,255,255,.55); }
.lu-card { width:min(440px,94vw); max-height:min(62vh,560px); overflow-y:auto; border-radius:24px;
  background:rgba(16,14,28,.55); border:1px solid rgba(255,255,255,.12);
  backdrop-filter:blur(24px); -webkit-backdrop-filter:blur(24px);
  box-shadow:0 30px 90px rgba(0,0,0,.55); padding:20px 20px 18px; box-sizing:border-box;
  animation:lu-rise .5s cubic-bezier(.2,.8,.2,1) both; }
.lu-cardhead { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.lu-cardhead h2 { margin:0; font-size:17px; font-weight:800; }
.lu-badge { flex-shrink:0; font-size:10.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase;
  color:#fff; background:rgba(255,255,255,.14); border-radius:999px; padding:4px 10px; }
.lu-badge.live { background:rgba(64,200,120,.25); }
.lu-verline { margin:7px 0 0; font-size:12.5px; color:rgba(255,255,255,.72); font-variant-numeric:tabular-nums; }
.lu-divider { height:1px; background:rgba(255,255,255,.12); margin:14px 0; }
.lu-abouthead { display:flex; align-items:center; justify-content:space-between; font-size:13.5px; font-weight:800; }
.lu-reltitle { margin:10px 0 6px; font-size:14.5px; font-weight:700; line-height:1.35; }
.lu-entry { display:flex; gap:8px; align-items:baseline; margin:0 0 8px; font-size:12.5px; line-height:1.5; color:rgba(255,255,255,.82); }
.lu-tag { flex-shrink:0; font-size:9.5px; font-weight:800; letter-spacing:.05em; text-transform:uppercase;
  border-radius:6px; padding:2px 7px; margin-top:1px; }
/* the type suffix is prefixed with lu- ON PURPOSE: the raw type is a class
 * name too ("fixed"), and the app's Tailwind stylesheet owns ".fixed"
 * (position:fixed) \u2014 once the app had booted, every What's new tag was
 * lifted out of flow ON TOP of its text. The lu- prefix is collision-free.
 * NOTE: no backticks in this comment \u2014 it lives inside the CSS template
 * literal, and a raw backtick here silently truncates the whole stylesheet. */
.lu-tag.lu-added { background:rgba(63,174,90,.22); color:#7fe39c; }
.lu-tag.lu-fixed { background:rgba(74,144,226,.22); color:#8ab6f2; }
.lu-tag.lu-changed, .lu-tag.lu-removed { background:rgba(224,140,63,.22); color:#eeb27a; }
.lu-tag.lu-info { background:rgba(255,255,255,.12); color:rgba(255,255,255,.8); }
.lu-music { margin:14px 0 2px; font-size:13px; font-weight:600; color:rgba(255,255,255,.85); }
.lu-barwrap { width:100%; margin-top:16px; }
.lu-barhead { display:flex; justify-content:space-between; font-size:12px;
  color:rgba(255,255,255,.7); margin-bottom:8px; font-variant-numeric:tabular-nums; }
.lu-bar { height:6px; border-radius:999px; background:rgba(255,255,255,.14); overflow:hidden; }
.lu-fill { height:100%; width:0%; border-radius:999px; background:#fff; transition:width .25s ease; }
.lu-log { width:100%; height:120px; margin-top:14px; overflow-y:auto; text-align:left;
  font:11px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; color:rgba(255,255,255,.6);
  background:rgba(255,255,255,.06); border-radius:10px; padding:10px 14px; box-sizing:border-box; }
.lu-log .ok::before { content:"\u2713 "; color:#8fd694; }
.lu-log .bad::before { content:"\u2717 "; color:#ff8a80; }
.lu-log .info::before { content:"\xB7 "; color:rgba(255,255,255,.4); }
.lu-ring { position:relative; margin:26px auto 0; height:56px; width:56px; }
.lu-ring i { position:absolute; height:6px; width:6px; border-radius:999px; background:#fff;
  animation:lu-dot 1.2s ease-in-out infinite; }
.lu-status { margin-top:16px; font-size:13px; color:rgba(255,255,255,.72); text-align:center; font-variant-numeric:tabular-nums; }
.lu-cta { all:unset; display:block; width:min(440px,94vw); box-sizing:border-box; text-align:center; cursor:pointer;
  background:linear-gradient(90deg,#2f6bff,#3ec6ff); color:#fff; font-size:14.5px; font-weight:800;
  border-radius:999px; padding:14px 18px; box-shadow:0 14px 40px rgba(47,107,255,.4);
  transition:transform .12s ease, filter .12s ease; animation:lu-rise .5s ease-out .1s both; }
.lu-cta:hover { filter:brightness(1.08); }
.lu-cta:active { transform:scale(.98); }
.lu-cta:disabled { opacity:.65; cursor:default; }
.lu-skip { all:unset; cursor:pointer; font-size:12px; font-weight:600; color:rgba(255,255,255,.55);
  padding:6px 10px; border-radius:8px; animation:lu-fade .5s ease-out .2s both; }
.lu-skip:hover { color:#fff; background:rgba(255,255,255,.08); }
.lu-min { all:unset; cursor:pointer; flex-shrink:0; width:26px; height:26px; display:flex;
  align-items:center; justify-content:center; border-radius:999px; background:rgba(255,255,255,.1);
  color:#fff; font-size:14px; font-weight:700; line-height:1; transition:background .12s ease, transform .12s ease; }
.lu-min:hover { background:rgba(255,255,255,.2); }
.lu-min:active { transform:scale(.92); }
.lu-bubble { all:unset; position:fixed; right:18px; bottom:18px; z-index:2147483599; cursor:pointer;
  display:flex; align-items:center; gap:9px; max-width:78vw; box-sizing:border-box; padding:10px 16px;
  border-radius:999px; background:rgba(16,14,28,.74); border:1px solid rgba(255,255,255,.16);
  backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px);
  box-shadow:0 16px 44px rgba(0,0,0,.5); color:#fff; font-family:Montserrat,Inter,system-ui,sans-serif;
  font-size:12.5px; font-weight:700; animation:lu-rise .35s cubic-bezier(.2,.8,.2,1) both; }
.lu-bubble:hover { filter:brightness(1.14); }
.lu-bubble:active { transform:scale(.97); }
.lu-bdot { flex-shrink:0; width:8px; height:8px; border-radius:999px; background:#3ec6ff;
  box-shadow:0 0 10px rgba(62,198,255,.9); }
.lu-bdot.ready { background:#40c878; box-shadow:0 0 10px rgba(64,200,120,.9); }
.lu-bdot.bad { background:#ff8a80; box-shadow:0 0 10px rgba(255,138,128,.9); }
.lu-btext { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-variant-numeric:tabular-nums; }
@keyframes lu-dot { 0%,100% { opacity:.15; } 40% { opacity:1; } }
@keyframes lu-fade { from { opacity:0; } to { opacity:1; } }
@keyframes lu-rise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
@keyframes lu-logo { from { opacity:0; transform:scale(.94); } to { opacity:1; transform:scale(1); } }
@media (prefers-reduced-motion: reduce) {
  #liner-upd, .lu-hero svg, .lu-card, .lu-cta, .lu-skip, .lu-log, .lu-status, .lu-bubble { animation:none; }
  .lu-ring i { animation:none; opacity:.6; }
}
`,d=null;function ce(){let t=n("div",{class:"lu-ring","aria-hidden":"true"});for(let e=0;e<8;e++){let i=e/8*Math.PI*2-Math.PI/2,a=n("i");a.style.left=`${50+40*Math.cos(i)}%`,a.style.top=`${50+40*Math.sin(i)}%`,a.style.transform="translate(-50%,-50%)",a.style.animationDelay=`${e*150}ms`,t.append(a)}return t}function Y(t={}){d||(d=n("div",{id:"liner-upd",role:"alertdialog","aria-label":"Liner update"}),document.body.append(d)),d.replaceChildren(n("style",{textContent:de}),n("div",{class:"lu-glow","aria-hidden":"true"}));let e=n("div",{class:"lu-wrap"}),i=n("div",{class:"lu-hero"}),a=n("div",{innerHTML:le}),o=a.firstElementChild;o&&t.logoGlow===!1&&(o.style.filter="none"),i.append(a,n("div",{class:"lu-name",textContent:"Liner"}),n("div",{class:"lu-sub",textContent:"Website version"}));let s=n("div",{class:"lu-card"});return e.append(i,s),d.append(e),{wrap:e,card:s}}function F(t){let e=n("div");if(!t)return e.append(n("p",{class:"lu-entry",textContent:"Performance and stability improvements."})),e;t.title&&e.append(n("p",{class:"lu-reltitle",textContent:t.title}));for(let i of t.entries??[]){let a=(i.type??"info").toLowerCase();e.append(n("div",{class:"lu-entry"},n("span",{class:`lu-tag lu-${a}`,textContent:a}),n("span",{textContent:i.text??""})))}return e.childElementCount||e.append(n("p",{class:"lu-entry",textContent:"Performance and stability improvements."})),e}function C(t,e,i){let a=n("div",{class:e,textContent:i});t.append(a),t.scrollTop=t.scrollHeight}function q(){return p||(p=n("button",{class:"lu-bubble","aria-live":"polite","aria-label":"Liner update \u2014 tap to reopen the update screen"}),k=n("span",{class:"lu-bdot"}),L=n("span",{class:"lu-btext"}),p.append(k,L),p.addEventListener("click",()=>{m=!1,p?.remove(),p=null,k=null,L=null,d&&(d.style.display="")}),document.body.append(p),p)}function y(t,e=""){m&&(q(),L&&(L.textContent=t),k&&(k.className=`lu-bdot${e?` ${e}`:""}`))}function ue(){d&&(m=!0,d.style.display="none",q())}function M(){let t=n("button",{class:"lu-min","aria-label":"Minimize the update screen and keep listening",textContent:"\u2013"});return t.addEventListener("click",ue),t}function w(t,e,i){let a=g(t.version),{card:o}=Y(),s=(t.assets??[]).reduce((c,u)=>c+(u.bytes||0),0);if(e==="available"||e==="error"){let c=n("div",{class:"lu-cardhead"},n("h2",{textContent:"Software version"}),n("span",{class:"lu-badge",textContent:e==="error"?"Retrying":"Update available"}),M());o.append(c,n("p",{class:"lu-verline",textContent:`v${a} \xB7 ${s>0?T(s):"update"}${t.generatedAt?` \xB7 ${new Date(t.generatedAt).toLocaleDateString()}`:""}`}),n("div",{class:"lu-divider"}));let u=n("div",{class:"lu-abouthead"},n("span",{textContent:"About this update"}));o.append(u,F(i?.total??null)),e==="error"&&o.append(n("p",{class:"lu-status",textContent:"The download failed \u2014 press the button to retry."}));let b=n("button",{class:"lu-cta",textContent:e==="error"?"Retry update":"Download update"});b.addEventListener("click",()=>{f||w(t,"downloading",i)});let h=n("button",{class:"lu-skip",textContent:"Continue on this version"});h.addEventListener("click",()=>{K=a,J()}),d.append(b,h),y(e==="error"?"Update failed \u2014 tap to retry":`Update available \xB7 v${a}`,e==="error"?"bad":"");return}if(e==="downloading"){o.append(n("div",{class:"lu-cardhead"},n("h2",{textContent:"Downloading update"}),n("span",{class:"lu-badge",textContent:`v${a}`}),M()),n("p",{class:"lu-verline",textContent:"you can keep using this window \u2014 minimize the card and keep listening while it downloads"}));let c=n("div",{class:"lu-barhead"}),u=n("span",{textContent:"0%"}),b=n("span",{textContent:""});c.append(u,b),o.append(n("div",{class:"lu-barwrap"},c,n("div",{class:"lu-bar"},n("div",{class:"lu-fill"}))));let h=n("div",{class:"lu-log","aria-live":"polite"});o.append(h),pe(t,i,{pct:u,bytes:b,fill:o.querySelector(".lu-fill"),log:h}),y("Downloading update\u2026 0%");return}if(e==="optimizing"){o.append(n("div",{class:"lu-cardhead"},n("h2",{textContent:"Update finished"}),n("span",{class:"lu-badge live",textContent:`v${a}`}),M()),n("p",{class:"lu-verline",textContent:"please let us prepare everything and optimize for a better experience"}),n("div",{class:"lu-divider"}),ce(),n("p",{class:"lu-status","aria-live":"polite",textContent:"Getting ready\u2026"})),ge(t,o.querySelector(".lu-status"));return}o.append(n("div",{class:"lu-cardhead"},n("h2",{textContent:"Everything is ready"}),n("span",{class:"lu-badge live",textContent:`v${a}`}),M()),n("p",{class:"lu-verline",textContent:"Update finished \u2014 please refresh the page to start the new version."}),n("div",{class:"lu-divider"}),n("p",{class:"lu-music",textContent:`v${a} is installed and waiting. Refresh whenever you like \u2014 your music keeps playing until then.`}));let r=n("button",{class:"lu-cta",textContent:"Refresh now"});r.addEventListener("click",()=>{r.disabled=!0,location.reload()}),d.append(r),y("Update ready \u2014 tap to refresh","ready")}function J(){d?.remove(),d=null,R="",m=!1,p?.remove(),p=null,k=null,L=null}async function pe(t,e,i){if(f)return;f=!0;let a=i?.log??n("div"),o=(t.assets??[]).map(r=>({path:oe(r.path)??"",bytes:r.bytes||0})).filter(r=>r.path),s=r=>{f=!1,w(t,r,e)};if(!o.length){f=!1,w(t,"optimizing",e);return}try{let r=o.every(l=>l.bytes>0),c=o.reduce((l,x)=>l+x.bytes,0),u=0,b=0,h=[],N=new Map,A=[...o],O=()=>{let l=r?b/Math.max(1,c):u/o.length,x=`${Math.min(100,Math.round(l*100))}%`;i?.fill&&(i.fill.style.width=x),i?.pct&&(i.pct.textContent=x),i?.bytes&&r&&(i.bytes.textContent=`${T(b)} / ${T(c)}`),m&&y(`Downloading update\u2026 ${x}`)},Q=async l=>{let x=0;try{let v=await fetch(l.path,{cache:"default"});if(!v.ok||!v.body)throw new Error(`HTTP ${v.status}`);let B=[],ee=v.body.getReader();for(;;){let{done:E,value:_}=await ee.read();if(E)break;x+=_.length,b+=_.length,B.push(_),O()}let te=B,D=new Uint8Array(x),U=0;for(let E of te)D.set(E,U),U+=E.length;N.set(l.path,D.buffer),u+=1,C(a,"ok",`${l.path.replace("/liner/","")} \u2014 ${T(x)}`)}catch(v){h.push(l.path),C(a,"bad",`${l.path.replace("/liner/","")} \u2014 ${v instanceof Error?v.message:"network error"}`)}};C(a,"info",`fetching ${o.length} files \u2026`);let X=Array.from({length:Math.min(2,A.length)},async()=>{for(;;){let l=A.shift();if(!l)return;await Q(l)}});if(await Promise.all(X),O(),h.length){C(a,"bad",`${h.length} file(s) failed`),s("error");return}C(a,"ok","download complete"),fe(N),f=!1,w(t,"optimizing",e)}catch(r){C(a,"bad",r instanceof Error?r.message:"unexpected error"),s("error")}}var H=[];function fe(t){H=[...t.entries()].map(([e,i])=>{let a="application/octet-stream";return e.endsWith(".js")?a="text/javascript; charset=utf-8":e.endsWith(".css")?a="text/css; charset=utf-8":e.endsWith(".html")?a="text/html; charset=utf-8":e.endsWith(".json")?a="application/json":e.endsWith(".png")?a="image/png":e.endsWith(".svg")?a="image/svg+xml":e.endsWith(".ico")?a="image/x-icon":e.endsWith(".woff2")&&(a="font/woff2"),{path:e,bytes:i,type:a}})}async function ge(t,e){if(f)return;f=!0;let i=g(t.version);try{let a=[...H];if(typeof caches<"u"&&a.length){let o=await caches.open(ie),s=0;for(let c of a){let u=new Response(c.bytes,{headers:{"content-type":c.type,"cache-control":"public, max-age=31536000, immutable"}});await o.put(c.path,u),s+=1,e.textContent=`Optimizing\u2026 ${s}/${a.length}`,m&&y(e.textContent)}let r=await fetch("/liner/index.html",{cache:"no-store"});r.ok&&(await o.put("/liner/index.html",r.clone()),await o.put("/liner/",r.clone()).catch(()=>{}))}else await new Promise(o=>setTimeout(o,400));H=[];try{localStorage.setItem(W,JSON.stringify({version:i,at:Date.now()}))}catch{}e.textContent="Everything is ready.",m&&y("Preparing the update\u2026","ready"),await new Promise(o=>setTimeout(o,700)),f=!1,w(t,"ready")}catch{e.textContent="Preparing failed \u2014 the refresh will still fetch the new version.",m&&y("Update ready \u2014 tap to refresh","ready"),f=!1,await new Promise(a=>setTimeout(a,1200)),w(t,"ready")}}function V(t,e){let{card:i}=Y({logoGlow:!0});i.append(n("div",{class:"lu-cardhead"},n("h2",{textContent:"Update successful"}),n("span",{class:"lu-badge live",textContent:"Installed"})),n("p",{class:"lu-verline",textContent:`v${e}${t?.date?` \xB7 ${t.date}`:""} \u2014 the update was applied, you are running the new version`}),n("div",{class:"lu-divider"}),n("div",{class:"lu-abouthead"},n("span",{textContent:"What's new"})),F(t),n("p",{class:"lu-music",textContent:"Ready to listen some music?"}));let a=n("button",{class:"lu-cta",textContent:"Let's go!"});a.addEventListener("click",()=>{try{localStorage.setItem(G,e)}catch{}J()}),d.append(a)}async function be(){if(!S)return;let t=null;try{t=JSON.parse(localStorage.getItem(W)??"null")}catch{t=null}let e=g(t?.version??"");if(!e||e!==g(S))return;let i="";try{i=g(localStorage.getItem(G)??"")}catch{}if(!i){let a=await $();V(P(a,e),e);return}if(i!==e){let a=await $();V(P(a,e),e)}}var Z=0;async function I(){Z=Date.now();let t=await re();if(!t||!se(t))return;let e=g(t.version);if(f||R===e||K===e)return;R=e;let i=await $();w(t,"available",{total:P(i,e)})}function j(){be(),I(),setInterval(()=>{I()},3e5),document.addEventListener("visibilitychange",()=>{document.visibilityState==="visible"&&Date.now()-Z>6e4&&I()})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",j,{once:!0}):j();})();
