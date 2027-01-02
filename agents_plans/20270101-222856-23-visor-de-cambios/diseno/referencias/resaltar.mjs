// ficheros.json (textos) -> resaltado.json: por versión, líneas de [color, estilo, texto]
import{createHighlighter}from'shiki';import fs from'fs';
const D='/tmp/maqueta-mapa-2/',F=JSON.parse(fs.readFileSync(D+'ficheros.json'));
const L={ts:'angular-ts',html:'angular-html',scss:'scss',java:'java',sql:'sql',properties:'properties'},tema='night-owl',h=await createHighlighter({themes:[tema],langs:Object.values(L)});
const col=[],ic=c=>{c=(c||'#d6deeb').toLowerCase();if(c=='#637777')c='#8ea4b3';let i=col.indexOf(c);return i<0?col.push(c)-1:i};
const tok=(t,f)=>{t=t.replace(/\r/g,'').replace(/\n$/,'');const r=h.codeToTokens(t,{lang:L[f.split('.').pop()],theme:tema}).tokens.map(l=>{const o=[];for(const x of l){const c=ic(x.color),e=Math.max(0,x.fontStyle||0),u=o.at(-1);if(u&&(u[0]==c&&u[1]==e||!x.content.trim()))u[2]+=x.content;else o.push([c,e,x.content])}return o.flat()});
 const v=r.map(l=>l.filter((_,i)=>i%3==2).join('')).join('\n');if(v!==t)throw new Error('texto distinto '+f);return r};
const R={};for(const[f,v]of Object.entries(F)){R[f]={};if(v.actual!=null)R[f].a=tok(v.actual,f);if(v.head!=null)R[f].h=v.head===v.actual?1:tok(v.head,f)}
fs.writeFileSync(D+'resaltado.json',JSON.stringify({col,f:R}));console.log(Object.keys(R).length,'ficheros',col.length,'colores');
