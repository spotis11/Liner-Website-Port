"use strict";(()=>{var y="2.3.0",H="/liner/version.json";var c=t=>t.trim().replace(/^[vV]/,""),x=t=>t>=1048576?`${(t/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(t/1024))} KB`,M="",_="",d=!1;try{localStorage.removeItem("liner_boot_splash_v1")}catch{}function P(t){try{let e=new URL(t,location.origin);return e.origin!==location.origin||!e.pathname.startsWith("/liner/")||e.pathname.includes("..")?null:e.pathname}catch{return null}}async function R(){try{let t=await fetch(H,{cache:"no-store"});if(!t.ok)return null;let e=await t.json();return e&&typeof e.version=="string"?e:null}catch{return null}}function V(t){return y?c(t.version)!==c(y):!1}var g=null,O=`
#liner-upd { position:fixed; inset:0; z-index:10000; display:flex; flex-direction:column;
  align-items:center; justify-content:center; background:#000; color:#fff;
  font-family:Montserrat,ui-sans-serif,system-ui,sans-serif; text-align:center;
  animation:lu-fade .5s ease both; }
#liner-upd button, #liner-upd a { font-family:inherit; }
.lu-logo { width:64px; height:auto; animation:lu-logo .9s ease-out both; }
.lu-word { margin-top:18px; font-size:28px; font-weight:600; letter-spacing:-0.01em;
  animation:lu-fade .9s ease-out .15s both; }
.lu-title { margin-top:26px; font-size:17px; font-weight:600; animation:lu-fade .5s ease-out .2s both; }
.lu-vers { margin-top:8px; font-size:13px; color:rgba(255,255,255,.65);
  font-variant-numeric:tabular-nums; animation:lu-fade .5s ease-out .25s both; }
.lu-btn { margin-top:24px; padding:11px 34px; border:none; border-radius:999px; cursor:pointer;
  background:#fff; color:#000; font-size:14px; font-weight:600; animation:lu-fade .5s ease-out .3s both;
  transition:opacity .15s ease; }
.lu-btn:hover { opacity:.85; }
.lu-btn:disabled { opacity:.4; cursor:default; }
.lu-skip { margin-top:14px; background:none; border:none; padding:4px 8px; cursor:pointer;
  font-size:12px; color:rgba(255,255,255,.5); text-decoration:underline; text-underline-offset:3px; }
.lu-skip:hover { color:rgba(255,255,255,.8); }
.lu-barwrap { width:min(340px,80vw); margin-top:22px; }
.lu-barhead { display:flex; justify-content:space-between; font-size:12px;
  color:rgba(255,255,255,.7); margin-bottom:8px; font-variant-numeric:tabular-nums; }
.lu-bar { height:6px; border-radius:999px; background:rgba(255,255,255,.14); overflow:hidden; }
.lu-fill { height:100%; width:0%; border-radius:999px; background:#fff; transition:width .25s ease; }
.lu-log { width:min(430px,86vw); height:132px; margin-top:18px; overflow-y:auto; text-align:left;
  font:11px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; color:rgba(255,255,255,.6);
  background:rgba(255,255,255,.06); border-radius:10px; padding:10px 14px;
  animation:lu-fade .5s ease-out .35s both; }
.lu-log .ok::before { content:"\u2713 "; color:#8fd694; }
.lu-log .bad::before { content:"\u2717 "; color:#ff8a80; }
.lu-log .info::before { content:"\xB7 "; color:rgba(255,255,255,.4); }
.lu-ring { position:relative; margin-top:34px; height:56px; width:56px; }
.lu-ring i { position:absolute; height:6px; width:6px; border-radius:999px; background:#fff;
  animation:lu-dot 1.2s ease-in-out infinite; }
.lu-status { margin-top:22px; font-size:14px; color:rgba(255,255,255,.7); }
@keyframes lu-dot { 0%,100% { opacity:.15; } 40% { opacity:1; } }
@keyframes lu-fade { from { opacity:0; } to { opacity:1; } }
@keyframes lu-logo { from { opacity:0; transform:scale(.94); } to { opacity:1; transform:scale(1); } }
@media (prefers-reduced-motion: reduce) {
  #liner-upd, .lu-logo, .lu-word, .lu-title, .lu-vers, .lu-btn, .lu-skip, .lu-log, .lu-status { animation:none; }
  .lu-ring i { animation:none; opacity:.6; }
}
`,z='<svg class="lu-logo" viewBox="0 0 45 35" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z" fill="white"/></svg>';function o(t,e={},...i){let n=document.createElement(t);for(let[s,r]of Object.entries(e))s==="textContent"||s==="innerHTML"?n[s]=r:n.setAttribute(s,r);for(let s of i)n.append(s);return n}function B(){let t=o("div",{class:"lu-ring","aria-hidden":"true"});for(let e=0;e<8;e++){let i=e/8*Math.PI*2-Math.PI/2,n=o("i");n.style.left=`${50+40*Math.cos(i)}%`,n.style.top=`${50+40*Math.sin(i)}%`,n.style.transform="translate(-50%,-50%)",n.style.animationDelay=`${e*150}ms`,t.append(n)}return t}function b(t,e){let i=t.version;g||(g=o("div",{id:"liner-upd",role:"alertdialog","aria-label":"Liner update"}),document.body.append(g)),g.replaceChildren(o("style",{textContent:O}),o("div",{innerHTML:z}));let n=g.lastElementChild;n.append(o("p",{class:"lu-word",textContent:"Liner"}));let s=()=>{d||b(t,"downloading")};if(e==="available"||e==="error"){n.append(o("p",{class:"lu-title",textContent:e==="error"?"Update failed":"New update available"}),o("p",{class:"lu-vers",textContent:y?`v${c(y)} \u2192 v${c(i)}${e==="error"?" \u2014 the download will be retried":""}`:`A new version (${c(i)}) is ready to install`}));let u=o("button",{class:"lu-btn",textContent:e==="error"?"Retry update":"Update now"});u.addEventListener("click",s);let p=o("button",{class:"lu-skip",textContent:"Continue on this version"});p.addEventListener("click",()=>{_=c(i),A()}),n.append(u,p);return}if(e==="downloading"){n.append(o("p",{class:"lu-title",textContent:"Downloading new update"}),o("p",{class:"lu-vers",textContent:"this can take a few minutes \u2014 you can keep this window open"}));let u=o("div",{class:"lu-barhead"}),p=o("span",{textContent:"0%"}),h=o("span",{textContent:""});u.append(p,h),n.append(o("div",{class:"lu-barwrap"},u,o("div",{class:"lu-bar"},o("div",{class:"lu-fill"}))));let m=o("div",{class:"lu-log","aria-live":"polite"});n.append(m),D(t,{pct:p,bytes:h,fill:n.querySelector(".lu-fill"),log:m});return}n.append(o("p",{class:"lu-title",textContent:"Getting ready\u2026"}),o("p",{class:"lu-vers",textContent:`preparing v${c(i)} \u2014 the app restarts by itself`}));let r=o("div",{class:"lu-log","aria-live":"polite"});n.append(B(),r),U(t,r)}function A(){g?.remove(),g=null,M=""}function l(t,e,i){let n=o("div",{class:e,textContent:i});t.append(n),t.scrollTop=t.scrollHeight}async function D(t,e){if(d)return;d=!0;let i=e?.log??o("div"),n=(t.assets??[]).map(r=>({path:P(r.path)??"",bytes:r.bytes||0})).filter(r=>r.path),s=r=>{d=!1,b(t,r)};if(!n.length){d=!1,b(t,"preparing");return}try{let r=n.every(a=>a.bytes>0),u=n.reduce((a,v)=>a+v.bytes,0),p=0,h=0,m=[],C=[...n],L=()=>{let a=r?h/Math.max(1,u):p/n.length;e?.fill&&(e.fill.style.width=`${Math.min(100,Math.round(a*100))}%`),e?.pct&&(e.pct.textContent=`${Math.min(100,Math.round(a*100))}%`),e?.bytes&&r&&(e.bytes.textContent=`${x(h)} / ${x(u)}`)},I=async a=>{let v=0;try{let f=await fetch(a.path,{cache:"default"});if(!f.ok||!f.body)throw new Error(`HTTP ${f.status}`);let $=f.body.getReader();for(;;){let{done:S,value:E}=await $.read();if(S)break;v+=E.length,h+=E.length,L()}p+=1,l(i,"ok",`${a.path.replace("/liner/","")} \u2014 ${x(v)}`)}catch(f){m.push(a.path),l(i,"bad",`${a.path.replace("/liner/","")} \u2014 ${f instanceof Error?f.message:"network error"}`)}};l(i,"info",`fetching ${n.length} files \u2026`);let N=Array.from({length:Math.min(2,C.length)},async()=>{for(;;){let a=C.shift();if(!a)return;await I(a)}});if(await Promise.all(N),L(),m.length){l(i,"bad",`${m.length} file(s) failed`),s("error");return}l(i,"ok","download complete"),s("preparing")}catch(r){l(i,"bad",r instanceof Error?r.message:"unexpected error"),s("error")}}async function U(t,e){if(!d){d=!0;try{l(e,"info","getting ready \u2026"),await fetch("/liner/",{cache:"reload"}),l(e,"ok","new version verified"),l(e,"info","launching v"+c(t.version)+" \u2026"),await new Promise(i=>setTimeout(i,900)),location.reload()}catch(i){l(e,"bad",i instanceof Error?i.message:"prepare failed"),d=!1,b(t,"error")}}}var T=0;async function w(){T=Date.now();let t=await R();if(!t||!V(t))return;let e=c(t.version);d||M===e||_===e||(M=e,b(t,"available"))}function k(){w(),setInterval(()=>{w()},3e5),document.addEventListener("visibilitychange",()=>{document.visibilityState==="visible"&&Date.now()-T>6e4&&w()})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",k,{once:!0}):k();})();
