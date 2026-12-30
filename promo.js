/* PixelProTech app spotlight. Add to any page: <script src="promo.js" defer></script> */
(()=>{
const FIRST=20, GAP=40, SHOW=15, MAX=99;   // seconds, seconds, seconds, cards per visit
const base=new URL('.',document.currentScript.src);
const store={get:k=>{try{return +sessionStorage[k]||0}catch(e){return 0}},set:(k,v)=>{try{sessionStorage[k]=v}catch(e){}}};
if(store.get('pptOff'))return;
const css=`:host{all:initial}
.c{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:min(300px,calc(100vw - 112px));box-sizing:border-box;
background:#12101c;color:#f2effa;border:1px solid #8b44ff66;border-radius:18px;padding:14px 16px;font:14px/1.45 system-ui,sans-serif;
box-shadow:0 14px 40px #0009;z-index:900;opacity:0;transform:translateY(16px);visibility:hidden;transition:.35s}
.c.on{opacity:1;transform:none;visibility:visible}
small{color:#14dcb4;letter-spacing:.12em;font-size:11px}b{display:block;font-size:16px;margin:4px 40px 2px 0}p{margin:0 0 10px;color:#b9b3cc}
a{display:block;color:inherit;text-decoration:none}a span{display:inline-block;background:#7b2ff7;color:#fff;border-radius:10px;padding:8px 14px;font-weight:600}
button{position:absolute;top:4px;right:4px;width:40px;height:40px;background:none;border:0;color:#b9b3cc;font-size:22px;cursor:pointer}
a:focus-visible,button:focus-visible{outline:2px solid #14dcb4;outline-offset:2px}
@media(prefers-reduced-motion:reduce){.c{transition:none}}`;
fetch(new URL('apps.json',base)).then(r=>r.json()).then(apps=>{
 if(!apps.length)return;
 const host=document.createElement('div');document.body.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`<style>${css}</style><aside class="c" aria-label="PixelProTech app"><a target="_blank" rel="noopener"><small>FROM PIXELPROTECH</small><b></b><p></p><span>Open app \u2192</span></a><a href="apps.html" style="margin-top:10px;text-decoration:underline">See all apps</a><button aria-label="Close and stop showing apps">\u00d7</button></aside>`;
 const $=s=>root.querySelector(s),card=$('.c');let timer,held=false;
 const hide=()=>{if(held)return void(timer=setTimeout(hide,3000));card.classList.remove('on')};
 const busy=()=>document.hidden||/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
 const show=()=>{const n=store.get('pptN');if(n>=MAX)return;
  if(busy())return void setTimeout(show,10000);
  let i=0;try{i=+(localStorage.pptI||Math.random()*999|0);localStorage.pptI=i+1}catch(e){}const app=apps[i%apps.length];
  $('b').textContent=app.name;$('p').textContent=app.text;$('a').href=app.url;
  card.classList.add('on');store.set('pptN',n+1);store.set('pptI',store.get('pptI')+1);
  timer=setTimeout(hide,SHOW*1000);setTimeout(show,GAP*1000)};
 card.onpointerenter=card.onfocusin=()=>held=true;card.onpointerleave=card.onfocusout=()=>held=false;
 $('button').onclick=()=>{store.set('pptOff',1);clearTimeout(timer);host.remove()};
 setTimeout(show,FIRST*1000);
}).catch(()=>{});
})();
