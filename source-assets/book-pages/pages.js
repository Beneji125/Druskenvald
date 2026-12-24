// Draws the pages of the books written for the bookstore, from the .txt file of
// each, into docs/books/<id>/:
//
//   cd source-assets/book-pages
//   npm install --no-save playwright sharp @fontsource/{marck-script,la-belle-aurore,special-elite,homemade-apple,nothing-you-could-do}
//   node pages.js
//
// Each line of a .txt file is a kind, a | and the words: T title, S S2 S3 lines
// under it, H heading, P paragraph, C a case from the hunters' own books (in the
// other hunter's hand), M materials, R signature, N1 N2 notes that two owners
// wrote in the margin beside the paragraph above.
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const DOCS = path.join(__dirname, '../../docs');
const W=1024,H=1536;
const font=f=>{const d=path.join(path.dirname(require.resolve(`@fontsource/${f}/package.json`)),'files');const p=fs.readdirSync(d).find(x=>x.endsWith('latin-400-normal.woff2')&&!x.includes('ext'));return `@font-face{font-family:'${f}';src:url(data:font/woff2;base64,${fs.readFileSync(`${d}/${p}`).toString('base64')})}`};
const BOOKS={
 'of-hags':{hand:true,box:[110,110,804,1290],css:`
  .body{font:31px/43px 'marck-script';font-kerning:none;color:#2a1a10}
  h1{font:92px/100px 'marck-script';text-align:center;margin:20px 0 6px} .S{text-align:center;font-size:35px;margin:0 0 20px} .S2{text-align:center;font-size:29px;line-height:38px;margin:0 50px 12px}
  .S3{text-align:center;margin:12px 0 26px;font-size:28px} h2{font:44px/50px 'marck-script';margin:30px 0 12px;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:9px}
  p{margin:0 0 17px} h2:first-child{margin-top:0} .C{font-family:'la-belle-aurore';font-size:30px;line-height:43px;margin-left:34px;color:#22222e} .R{text-align:right;font-size:36px} b{font-weight:400;text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:1.5px}`,
  paper:['#d9bd86','#7a4a17',.55]},
 'familiars-companion':{hand:false,box:[96,110,600,1300],css:`
  .body{font:20px/29px 'special-elite';color:#231d18}
  h1{font:42px/52px 'special-elite';text-align:center;margin:30px 0 16px} .S{text-align:center;margin:0 20px 16px} .S2{text-align:center;margin:0 0 10px} .S3{text-align:center;margin:0 0 34px}
  h2{font:23px/31px 'special-elite';margin:30px 0 13px;text-align:center} p{margin:0 0 15px} .M{text-align:center;font-size:18px;margin-bottom:15px;padding:0 20px;line-height:25px} b{font-weight:400;text-decoration:underline;text-underline-offset:4px}
  .body>h2:first-child{margin-top:0} .note{position:absolute;left:722px;width:262px} .N1{font:23px/36px 'homemade-apple';color:#3b2a1c} .N2{font:24px/31px 'nothing-you-could-do';color:#1f3566;-webkit-text-stroke:.5px #1f3566}`,
  paper:['#efe3c4','#8a6a3a',.3]}};
const paper=([c,e,a],n)=>`<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0"><defs>
 <filter id="p" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="6" seed="${n*7+3}"/><feDiffuseLighting surfaceScale="1.1" lighting-color="#fff" diffuseConstant="1.13"><feDistantLight azimuth="225" elevation="63"/></feDiffuseLighting></filter>
 <filter id="b" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".0045 .006" numOctaves="4" seed="${n*13+5}"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .25  0 0 0 0 .08  0 2.4 0 0 -1.05"/></filter>
 <filter id="s" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="${n*5+2}"/><feColorMatrix values="0 0 0 0 .4  0 0 0 0 .22  0 0 0 0 .08  0 0 9 0 -6.6"/></filter>
 <radialGradient id="v" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="${e}" stop-opacity="0"/><stop offset="1" stop-color="${e}" stop-opacity="${a}"/></radialGradient></defs>
 <rect width="100%" height="100%" fill="${c}"/><rect width="100%" height="100%" filter="url(#p)" style="mix-blend-mode:multiply"/><rect width="100%" height="100%" filter="url(#b)" opacity="${a*.75}"/><rect width="100%" height="100%" filter="url(#s)" opacity="${a*.7}"/><rect width="100%" height="100%" fill="url(#v)"/></svg>`;
(async()=>{const b=await chromium.launch();
for(const [id,B] of Object.entries(BOOKS)){
 const css=['marck-script','la-belle-aurore','special-elite','homemade-apple','nothing-you-could-do'].map(font).join('')+`*{box-sizing:border-box}body{margin:0;width:${W}px;height:${H}px;overflow:hidden;position:relative}.body{position:absolute;left:${B.box[0]}px;top:${B.box[1]}px;width:${B.box[2]}px}`+B.css;
 const blocks=fs.readFileSync(path.join(__dirname,`${id}.txt`),'utf8').trim().split('\n').map(l=>{const i=l.indexOf('|');return[l.slice(0,i),l.slice(i+1)]});
 const g=await b.newPage({viewport:{width:W,height:H}});
 await g.setContent(`<style>${css}</style>`+`<div class="body"></div>`);
 await g.evaluate(async()=>{for(const f of document.fonts)await f.load()});
 const pages=await g.evaluate(({blocks,H,box})=>{
  const el=document.querySelector('.body'),max=box[3];const pages=[];let cur=[],notes=[];
  const mk=(k,h,cont)=>k==='T'?`<h1>${h}</h1>`:k==='H'?`<h2>${h}</h2>`:`<p class="${k}">${h}</p>`;
  const fits=a=>{el.innerHTML=a.join('');return el.lastElementChild.offsetTop+el.lastElementChild.offsetHeight<=max};
  const flush=()=>{let carry=[];while(cur.length&&/^<h2|class="M"/.test(cur[cur.length-1]))carry.unshift(cur.pop());pages.push({html:cur.join(''),notes});cur=carry;notes=[]};
  const lines=(a)=>{el.innerHTML=a.join('');const p=el.lastElementChild;return Math.round(p.offsetHeight/parseFloat(getComputedStyle(p).lineHeight))};
  for(const[k,h]of blocks){
   if(k[0]==='N'){el.innerHTML=cur.join('');const p=el.lastElementChild;notes.push({k,h,y:p.offsetTop+Math.min(p.offsetHeight*.25,60)});continue}
   if(fits([...cur,mk(k,h)])){cur.push(mk(k,h));continue}
   if(k==='P'||k==='C'){const w=h.split(' ');let n=w.length-1;while(n>0&&!fits([...cur,mk(k,w.slice(0,n).join(' '))]))n--;
     // never leave one line alone at the foot or head of a page
     while(n>0&&lines([mk(k,w.slice(n).join(' '))])<2)n--;
     if(n>0&&lines([mk(k,w.slice(0,n).join(' '))])>=2&&!/<b>[^<]*$/.test(w.slice(0,n).join(' '))){cur.push(mk(k,w.slice(0,n).join(' ')));flush();cur.push(mk(k,w.slice(n).join(' ')));continue}}
   flush();cur.push(mk(k,h));}
  if(cur.length)flush();return pages},{blocks,H,box:B.box});
 const out=path.join(DOCS,'books',id);fs.mkdirSync(out,{recursive:true});for(const f of fs.readdirSync(out))if(/^\d+\.webp$/.test(f))fs.unlinkSync(path.join(out,f));
 for(let i=0;i<pages.length;i++){const P=pages[i];
  let ny=0;await g.setContent(`<style>${css}</style>${paper(B.paper,i+1)}<svg width="0" height="0" style="position:absolute"><filter id="ink" x="-.02" y="-.02" width="1.04" height="1.04"><feTurbulence type="fractalNoise" baseFrequency="${B.hand?.04:.6}" numOctaves="2" seed="${i+2}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${B.hand?3.2:1.3}" result="g"/><feTurbulence type="fractalNoise" baseFrequency="${B.hand?.012:.3}" numOctaves="2" seed="${i+9}"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 0 .2" result="m"/><feComposite in="g" in2="m" operator="in"/></filter></svg>
  <div style="position:absolute;inset:0;mix-blend-mode:multiply;filter:url(#ink)"><div class="body">${P.html}</div>${P.notes.map((n,j)=>`<div class="note ${n.k}" style="top:${n.y+B.box[1]}px;transform:rotate(${[-2,1.5,-1.2][j%3]}deg)">${n.h.replace('&','&amp;')}</div>`).join('')}
  <div style="position:absolute;top:${B.hand?48:52}px;left:${B.box[0]}px;width:${B.box[2]}px;text-align:center;font:${B.hand?"32px 'marck-script'":"18px 'special-elite'"};color:#2a1a10">${i?(B.hand?i+1+'.':'- '+(i+1)+' -'):''}</div></div>`);
  await g.evaluate(async({hand,H})=>{for(const f of document.fonts)await f.load();
   const N=[...document.querySelectorAll('.note')],T=[];let last=0;for(const n of N){const t=Math.max(n.offsetTop,last);T.push(t);last=t+n.offsetHeight+16}
   let lim=H-80;for(let i=N.length-1;i>=0;i--){T[i]=Math.min(T[i],lim-N[i].offsetHeight);lim=T[i]-16;N[i].style.top=T[i]+'px'}
   if(hand){let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647-.5;const w=document.createTreeWalker(document.querySelector('.body'),4);const ts=[];while(w.nextNode())ts.push(w.currentNode);
    for(const t of ts){const f=document.createDocumentFragment();for(const x of t.data.split(/( )/)){if(x===' '||!x){f.append(x);continue}const e=document.createElement('span');e.textContent=x;e.style.cssText=`position:relative;top:${(r()*3.4).toFixed(1)}px`;f.append(e)}t.replaceWith(f)}}},{hand:B.hand,H});
  const png=await g.screenshot();await sharp(png).webp({quality:80}).toFile(path.join(out,`${String(i+1).padStart(2,'0')}.webp`));}
 console.log(id,pages.length);await g.close()}
await b.close()})()
