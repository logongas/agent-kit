// ficheros.json -> diferencias.json. El emparejado y las palabras son los de /tmp/maqueta-diff/hacer.mjs (vista B).
// Filas: ['=',n,o] ['+',n] ['-',o] ['p',partes]; parte: [n, marcasNueva, o|null, desde, hasta, marcasAntes]
import{diffLines,diffArrays}from'diff';import fs from'fs';
const D='/tmp/maqueta-mapa-2/',F=JSON.parse(fs.readFileSync(D+'ficheros.json'));
const limpia=t=>t.replace(/\r/g,'').replace(/\n$/,''),lin=s=>s.split('\n').map((t,i)=>({n:i+1,t}));
const tok=(l,i)=>[...l.t.matchAll(/\?\.|[\p{L}\p{N}_$]+|[^\s]/gu)].map(x=>({s:x[0],l:i,a:x.index,b:x.index+x[0].length}));
const words=s=>s.match(/[\p{L}\p{N}_]{2,}/gu)||[];
function sim(a,b){const A=words(a),B=words(b);const r=[...B];let c=0;for(const w of A){const i=r.indexOf(w);if(i>=0){c++;r.splice(i,1)}}if(A.length<2||!B.length)return 0;return Math.max(2*c/(A.length+B.length),A.length<5||B.length>0?c/A.length*.8:0)*(c>=2?1:0)}
const esWord=s=>/[\p{L}\p{N}]/u.test(s),com=x=>/^(\/\/|\/?\*|<!--)/.test(x.t.trim());
function hunk(os,ns){const memo=new Map;const go=(i,j)=>{if(i==os.length)return{s:0,f:ns.slice(j).map(n=>({k:'nueva',n}))};if(j==ns.length)return{s:0,f:os.slice(i).map(o=>({k:'borrada',o}))};const key=i+','+j;if(memo.has(key))return memo.get(key);
 let r=go(i+1,j);let best={s:r.s,f:[{k:'borrada',o:os[i]},...r.f]};r=go(i,j+1);if(r.s>=best.s)best={s:r.s,f:[{k:'nueva',n:ns[j]},...r.f]};
 const co=com(os[i]);for(let g=1;g<=10&&j+g<=ns.length;g++){const gr=ns.slice(j,j+g);if(gr.some(x=>com(x)!=co))break;const s=g==1&&gr[0].t.trim()&&gr[0].t.trim()===os[i].t.trim()?1:sim(os[i].t,gr.map(x=>x.t).join(' '));if(s<.5)continue;const q=go(i+1,j+g),v=s-(g-1)*.005+q.s;if(v>best.s)best={s:v,f:[{k:'par',o:os[i],ns:gr},...q.f]}}
 memo.set(key,best);return best};return go(0,0).f}
function dif(a,b){const O=lin(a),N=lin(b),filas=[];let oi=0,ni=0;const ch=diffLines(a+'\n',b+'\n');
 for(let i=0;i<ch.length;i++){const c=ch[i];if(!c.added&&!c.removed){for(let k=0;k<c.count;k++)filas.push({k:'igual',n:N[ni++],o:O[oi++]});continue}
  let os=[],ns=[];for(;i<ch.length&&(ch[i].added||ch[i].removed);i++){if(ch[i].removed){os.push(...O.slice(oi,oi+ch[i].count));oi+=ch[i].count}else{ns.push(...N.slice(ni,ni+ch[i].count));ni+=ch[i].count}}i--;filas.push(...hunk(os,ns))}
 for(let i=0;i<filas.length;i++){const f=filas[i];if(f.k!='par')continue;const p=filas[i-1],q=filas[i+1],o=f.o.t.trim();const sig=x=>x?.k=='nueva'&&!/[\p{L}]/u.test(x.n.t)&&x.n.t.trim();
  if(sig(q)&&o.endsWith(sig(q))&&!f.ns.at(-1).t.trim().endsWith(sig(q))){f.ns.push(q.n);filas.splice(i+1,1)}
  if(sig(p)&&o.startsWith(sig(p))&&!f.ns[0].t.trim().startsWith(sig(p))){f.ns.unshift(p.n);filas.splice(i-1,1);i--}}
 return filas.map(f=>f.k=='igual'?['=',f.n.n,f.o.n]:f.k=='nueva'?['+',f.n.n]:f.k=='borrada'?['-',f.o.n]:f.ns.length==1&&f.ns[0].t.trim()===f.o.t.trim()?['s',f.ns[0].n,f.o.n]:['p',partes(f)])}
function partes(f){const A=tok(f.o,0),B=f.ns.flatMap((l,i)=>tok(l,i));let i=0,j=0;const cs=[];
 let p0=0,p1=0;while(p0<A.length&&p0<B.length&&A[p0].s==B[p0].s)p0++;while(p1<A.length-p0&&p1<B.length-p0&&A[A.length-1-p1].s==B[B.length-1-p1].s)p1++;const S=x=>x.slice(p0,x.length-p1).map(y=>y.s);if(p0){cs.push({eq:1,w:9,i0:0,i1:p0,j0:0,j1:p0});i=j=p0}
 for(const d of diffArrays(S(A),S(B))){const u=cs.at(-1);if(!d.added&&!d.removed){i+=d.count;j+=d.count;cs.push({eq:1,w:d.value.filter(esWord).length,i0:i-d.count,i1:i,j0:j-d.count,j1:j})}
  else{const t=u&&!u.eq?u:(cs.push({i0:i,i1:i,j0:j,j1:j}),cs.at(-1));if(d.added){j+=d.count;t.j1=j}else{i+=d.count;t.i1=i}}}
 if(p1)cs.push({eq:1,w:9,i0:A.length-p1,i1:A.length,j0:B.length-p1,j1:B.length});
 // dónde empieza en la línea de antes lo que ahora es la línea l
 const corte=f.ns.map((_,l)=>{if(!l)return 0;const k=B.findIndex(x=>x.l>=l);if(k<0)return A.length;const c=cs.find(c=>k>=c.j0&&k<c.j1);return c.eq?c.i0+k-c.j0:k==c.j0?c.i0:c.i1});
 const r=[];for(let k=0;k<cs.length;k++){const c={...cs[k]},u=r.at(-1),p=r.at(-2);if(!c.eq&&u?.eq&&p&&!p.eq&&((u.w==0&&u.j1-u.j0<=2)||(u.w<=1&&com(f.o)))&&(B[p.j0]??B[0]).l==(B[c.j1-1]??B[0]).l){r.pop();p.i1=c.i1;p.j1=c.j1}else r.push(c)}
 const cb=r.filter(c=>!c.eq);
 return f.ns.map((l,x)=>{const i0=corte[x],i1=x+1<f.ns.length?corte[x+1]:A.length,mn=[],mo=[];
  for(const c of cb){const js=B.slice(c.j0,c.j1).filter(t=>t.l==x),is=A.slice(Math.max(c.i0,i0),Math.min(c.i1,i1));
   if(f.ns.length>1&&!is.length&&js.length==1&&js[0].s==',')continue;
   if(js.length)mn.push([js[0].a,js.at(-1).b]);
   if(is.length){mo.push([is[0].a,is.at(-1).b]);if(!js.length){const t=B[c.j0]?.l==x?B[c.j0].a:B[c.j0-1]?.l==x?B[c.j0-1].b:null;if(t!=null)mn.push([t,t])}}}
  const seg=A.slice(i0,i1),con=(mn.length||mo.length||f.ns.length==1)&&seg.length;
  // solo cambian los espacios: se marca entera, para que no parezca igual
  return con?[l.n,mn,f.o.n,seg[0].a,seg.at(-1).b,mo]:[l.n,mn,null]})}
const R={};let par=0;for(const[f,v]of Object.entries(F)){if(v.head==null||v.actual==null||v.head===v.actual)continue;const a=limpia(v.head),b=limpia(v.actual),r=dif(a,b);R[f]=r;
 // comprobación: con las filas se reconstruyen las dos versiones
 const n=r.flatMap(x=>'=+s'.includes(x[0])?[x[1]]:x[0]=='p'?x[1].map(y=>y[0]):[]),N=b.split('\n').length,O=a.split('\n').length,o=r.reduce((s,x)=>s+(x[0]!='+'),0);
 if(n.length!=N||n.some((x,i)=>x!=i+1)||o!=O)throw new Error('no cuadra '+f+' '+[n.length,N,o,O]);par+=r.filter(x=>x[0]=='p'&&x[1].length>1).length;
 const mudo=r.filter(x=>x[0]=='p'&&x[1].every(y=>!y[1].length&&!(y[5]||[]).length)).length;if(mudo)console.log('sin palabra marcada (solo espacios)',mudo,f.split('/').pop())}
fs.writeFileSync(D+'diferencias.json',JSON.stringify(R));console.log(Object.keys(R).length,'ficheros con diff; líneas partidas',par);
