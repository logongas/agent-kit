// Mete colocar.mjs en una copia del mapa y saca las imágenes
const{createRequire}=require('module');const{chromium}=createRequire(process.argv[2]+'/banco/front/package.json')('@playwright/test');const fs=require('fs');
let h=fs.readFileSync('orig/mapa.html','utf8');const mod=fs.readFileSync('colocar.mjs','utf8').replace(/^export (async )?/gm,'$1').replace(/<\//g,'<\\/'),orden=fs.readFileSync('orden.json','utf8');
const cambia=(a,b)=>{if(!h.includes(a))throw Error('no está: '+a);h=h.replace(a,()=>b)};
cambia('POS=colocar();calcular();','POS=colocar();calcular();mio();');
cambia("el('path',{d:qc?","el('path',{d:f.pts?redondo(f.pts.map(p=>P(...p,.03))):qc?");
cambia('for(let i=0;i<=5;i++)if(!f.sel)','if(f.pts){for(let k=1;k<f.pts.length;k++){const a=P(...f.pts[k-1],.03),b=P(...f.pts[k],.03),n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/7);for(let j=0;j<=n;j++)flo.push([a[0]+(b[0]-a[0])*j/n-3,a[1]+(b[1]-a[1])*j/n-3,6,6])}}else for(let i=0;i<=5;i++)if(!f.sel)');
cambia('nums.push([q,r,t,c])}','nums.push([...(f.pts?largo(f.pts).map(p=>P(...p,.03)):[q,r]),t,c])}');
cambia('for(const ob of e.pr<2&&vi?','for(const ob of e.pr<2?');
cambia('et.sort((a,b)=>a.pr-b.pr||b.p[1]-a.p[1])','et.sort((a,b)=>a.pr-b.pr||(vi?a.p[1]-b.p[1]:b.p[1]-a.p[1]))');
const extra=`<script>const LIB=(()=>{${mod};return{colocar,rutas}})(),ORDEN=${orden};
const largo=p=>{let m=0,r=[p[0],p[1]];for(let i=1;i<p.length;i++){const d=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);if(d>m){m=d;r=[p[i-1],p[i]]}}return r};
const redondo=q=>{let d='M'+q[0];for(let i=1;i<q.length-1;i++){const[a,b,c]=[q[i-1],q[i],q[i+1]],k=(u,v)=>{const l=Math.hypot(v[0]-u[0],v[1]-u[1]),t=Math.min(9,l/2)/l;return[u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t]};d+='L'+k(b,a)+'Q'+b+' '+k(b,c)}return d+'L'+q.at(-1)};
function mio(){const a=POS,r=LIB.colocar({nodos:D.nodos,orden:ORDEN,abiertas:st.ab,visible:i=>!!a[i],flechas:FL.map(f=>({de:f.x,a:f.y,paso:f.via})),alto:i=>N[i].h??.6,fuera:i=>!!a[i].fuera,tam:i=>a[i].w});POS=r.pos;FL.forEach((f,i)=>f.pts=r.rutas[i])}</script>`;
h=h.replace('<script>',()=>extra+'<script>');fs.writeFileSync('mapa-colocado.html',h);
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1600,height:900}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file:///tmp/maqueta-colocar/mapa-colocado.html');await p.waitForTimeout(700);
for(const[n,js]of[['paginado-despues','verVista(0)'],['cerrado',"ir({...nuevo(),ab:new Set(['front','back']),aux:true})"],['api-despues',"ir({...nuevo(),ab:new Set(['front','back','front/api']),foco:'front/api',aux:true})"],['padre-despues','verVista(1)']]){await p.evaluate(js);await p.waitForTimeout(900);await p.screenshot({path:n+'.png'});console.log(n,await p.evaluate(()=>['escala',cam.S.toFixed(1),'perdidos',perdidos.join()].join(' ')))}
await b.close()})()
