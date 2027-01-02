import ELK from 'elkjs';import dagre from '@dagrejs/dagre';import fs from 'fs';import{ordenar,colocar}from'./colocar.mjs';
const M=JSON.parse(fs.readFileSync('orig/modelo.json')),C=JSON.parse(fs.readFileSync('casos.json')),elk=new ELK(),N=new Map(M.nodos.map(n=>[n.id,n]));
const ruta=id=>{const r=[];for(let i=id;i;i=N.get(i)?.padre)r.unshift(i);return r};
const dato=new Set(['modelo','mapper']),peso=r=>r[2]=='implementa'?3:(dato.has(N.get(r[1]).tipo)||dato.has(N.get(r[0]).tipo)?.1:r[2]=='abre'?2:1);
export{M,C,N,peso};
const casos=['cerrado','paginado','api'],hijos=c=>M.nodos.filter(n=>(n.padre??'')==c).map(n=>n.id);
const fl=k=>C[k].fl.map(f=>({de:f.x,a:f.y,paso:f.via}));
// ---- colocaciones
const lin=(a,b)=>{const m=(p,q,r,s)=>{const l=Math.max(p,r),h=Math.min(q,s);return h-l>.4?(l+h)/2:null},mx=m(a.x,a.x+a.w,b.x,b.x+b.w),my=m(a.y,a.y+a.h,b.y,b.y+b.h);
 if(mx!=null&&my==null)return a.y<b.y?[[mx,a.y+a.h],[mx,b.y]]:[[mx,a.y],[mx,b.y+b.h]];if(my!=null&&mx==null)return a.x<b.x?[[a.x+a.w,my],[b.x,my]]:[[a.x,my],[b.x+b.w,my]];
 const ca=[a.x+a.w/2,a.y+a.h/2],cb=[b.x+b.w/2,b.y+b.h/2],c=(o,r,t)=>{const dx=t[0]-o[0],dy=t[1]-o[1],k=Math.min(dx?r.w/2/Math.abs(dx):9,dy?r.h/2/Math.abs(dy):9,.45);return[o[0]+dx*k,o[1]+dy*k]};return[c(ca,a,cb),c(cb,b,ca)]};
const mano=k=>({pos:C[k].pos,r:fl(k).map(f=>lin(C[k].pos[f.de],C[k].pos[f.a]))});
const Z=10;
async function conElk(vis,flechas,ext={},est=null){const nodo=i=>{const v=vis[i],h=hijos(i).filter(x=>vis[x]);const b={id:i,...(est?.[i]?{x:est[i].x*Z,y:est[i].y*Z}:{})};return v.t=='abierta'?{...b,children:h.map(nodo),layoutOptions:{'elk.padding':'[top=5,left=6,bottom=11,right=6]',...ext}}:{...b,width:v.w*Z,height:v.h*Z}};
 const g=await elk.layout({id:'r',layoutOptions:{'elk.algorithm':'layered','elk.direction':'RIGHT','elk.hierarchyHandling':'INCLUDE_CHILDREN','elk.edgeRouting':'ORTHOGONAL','elk.layered.spacing.nodeNodeBetweenLayers':'12','elk.spacing.nodeNode':'8','elk.json.edgeCoords':'ROOT','elk.json.shapeCoords':'ROOT','elk.randomSeed':'1',...ext},children:hijos('').filter(x=>vis[x]).map(nodo),edges:flechas.map((f,i)=>({id:'e'+i,sources:[f.de],targets:[f.a]}))});
 const pos={},r=[];(function rec(n){for(const c of n.children||[]){pos[c.id]={x:c.x/Z,y:c.y/Z,w:c.width/Z,h:c.height/Z,t:vis[c.id].t};rec(c)}for(const e of n.edges||[]){const s=e.sections?.[0];r[+e.id.slice(1)]=s?[s.startPoint,...(s.bendPoints||[]),s.endPoint].map(p=>[p.x/Z,p.y/Z]):null}})(g);return{pos,r}}
function conDagre(vis,flechas){const g=new dagre.graphlib.Graph({compound:true,multigraph:true});g.setGraph({rankdir:'LR',nodesep:8,ranksep:12,edgesep:3});g.setDefaultEdgeLabel(()=>({}));
 for(const i in vis)g.setNode(i,{width:vis[i].w*Z,height:vis[i].h*Z});for(const i in vis){const p=N.get(i).padre;if(p&&vis[p])g.setParent(i,p)}
 const hoja=i=>{while(vis[i].t=='abierta')i=hijos(i).find(x=>vis[x]);return i};let malas=0;flechas.forEach((f,i)=>{const a=hoja(f.de),b=hoja(f.a);if(a!=f.de||b!=f.a)malas++;g.setEdge(a,b,{},'e'+i)});dagre.layout(g);
 const pos={};for(const i in vis){const n=g.node(i);pos[i]={x:(n.x-n.width/2)/Z,y:(n.y-n.height/2)/Z,w:n.width/Z,h:n.height/Z,t:vis[i].t}}return{pos,r:flechas.map((f,i)=>{const e=g.edges().find(e=>e.name=='e'+i);return g.edge(e).points.map(p=>[p.x/Z,p.y/Z])}),malas}}
// ---- medidas
const cz=(a,b,c,d)=>{const o=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]),e=1e-7,s=x=>x>e?1:x<-e?-1:0;return s(o(a,b,c))*s(o(a,b,d))<0&&s(o(c,d,a))*s(o(c,d,b))<0};
function mide({pos,r},flechas){let cru=0,len=0,pis=0;r.forEach((p,i)=>{if(!p)return;for(let k=1;k<p.length;k++)len+=Math.hypot(p[k][0]-p[k-1][0],p[k][1]-p[k-1][1]);
 const f=flechas[i],pr=new Set([...ruta(f.de),...ruta(f.a)]);let toca=0;for(const id in pos){const v=pos[id];if(v.t=='abierta'||pr.has(id))continue;for(let k=1;k<p.length;k++)for(let t=0;t<=1;t+=.02){const x=p[k-1][0]+(p[k][0]-p[k-1][0])*t,y=p[k-1][1]+(p[k][1]-p[k-1][1])*t;if(x>v.x+.05&&x<v.x+v.w-.05&&y>v.y+.05&&y<v.y+v.h-.05){toca=1}}}pis+=toca;
 for(let j=0;j<i;j++)if(r[j])for(let k=1;k<p.length;k++)for(let l=1;l<r[j].length;l++)if(cz(p[k-1],p[k],r[j][l-1],r[j][l]))cru++});
 const V=Object.values(pos),W=Math.max(...V.map(v=>v.x+v.w))-Math.min(...V.map(v=>v.x)),H=Math.max(...V.map(v=>v.y+v.h))-Math.min(...V.map(v=>v.y));
 const atras=flechas.filter(f=>pos[f.a].x+pos[f.a].w/2<pos[f.de].x+pos[f.de].w/2-.1).length;return{cru,len:+len.toFixed(0),pis,tam:+(W+H).toFixed(0),atras,nulas:r.filter(p=>!p).length}}
// parejas de hermanos que cambian de lado (antes A a la izquierda o encima de B; luego, al revés)
function mueve(a,b){let n=0,m=0;const ids=Object.keys(a).filter(i=>b[i]);const rel=(p,i,j)=>{const A=p[i],B=p[j],s=(u,w,v,z)=>u+w<=v+.01?-1:v+z<=u+.01?1:0;return[s(A.x,A.w,B.x,B.w),s(A.y,A.h,B.y,B.h)]};
 for(let i=0;i<ids.length;i++)for(let j=0;j<i;j++){if(N.get(ids[i]).padre!=N.get(ids[j]).padre)continue;n++;const p=rel(a,ids[i],ids[j]),q=rel(b,ids[i],ids[j]);if(p[0]*q[0]<0||p[1]*q[1]<0)m++}return[m,n]}
const res={};
async function prueba(nom,f){const o={},R={};let ms=0;for(const k of casos){const t=performance.now();R[k]=await f(k);const d=performance.now()-t;ms=Math.max(ms,d);o[k]=mide(R[k],fl(k))}const mv=[['cerrado','paginado'],['cerrado','api'],['paginado','api']].map(([a,b])=>mueve(R[a].pos,R[b].pos)).reduce((s,x)=>[s[0]+x[0],s[1]+x[1]]);
 console.log(nom.padEnd(22),casos.map(k=>k+' '+JSON.stringify(o[k]).replace(/"/g,'')).join('\n'.padEnd(24)),'\n'.padEnd(23),'cambian de lado',mv.join('/'),' ms',ms.toFixed(0));res[nom]=R;return R}
if(process.argv[1].endsWith('medir.mjs')){
await elk.layout({id:'x',children:[]});
await prueba('mano',mano);
await prueba('dagre/vista',k=>conDagre(C[k].pos,fl(k)));
await prueba('elk/vista',k=>conElk(C[k].pos,fl(k)));
// elk con mapa completo una vez, y en cada vista el modo interactivo con esas posiciones
const todo=Object.fromEntries(M.nodos.filter(n=>n.hoja||hijos(n.id).length).map(n=>[n.id,{w:1.1,h:1.1,t:n.hoja?'hoja':'abierta'}]));
let t=performance.now();const rel=M.rel.map(r=>({de:r[0],a:r[1]}));const full=await conElk(todo,rel);console.log('elk mapa completo ms',(performance.now()-t).toFixed(0),JSON.stringify(mide(full,rel)));
const int={'elk.layered.cycleBreaking.strategy':'INTERACTIVE','elk.layered.layering.strategy':'INTERACTIVE','elk.layered.crossingMinimization.semiInteractive':'true'};
try{await prueba('elk/interactivo',k=>conElk(C[k].pos,fl(k),int,full.pos))}catch(e){console.log('interactivo falla',e.message)}
t=performance.now();const orden=await ordenar(elk,M.nodos,M.rel,{peso});console.log('ordenar ms',(performance.now()-t).toFixed(0));fs.writeFileSync('orden.json',JSON.stringify(orden,null,1));
const mio=pliega=>k=>{const c=C[k],q=colocar({nodos:M.nodos,orden,abiertas:c.ab,visible:i=>!!c.pos[i],flechas:fl(k),alto:i=>C.h[i]??.6,fuera:i=>!!c.pos[i].fuera,tam:i=>c.pos[i].w,pliega});return{pos:q.pos,r:q.rutas}};
await prueba('orden fijo, recto',mio(false));await prueba('orden fijo, en U',mio(true));
for(const c in orden)if(orden[c].length>1)console.log(c||'(raiz)',orden[c].map(l=>l.map(i=>i.split('/').pop()).join(',')).join(' → '));
fs.writeFileSync('res.json',JSON.stringify(res));}
