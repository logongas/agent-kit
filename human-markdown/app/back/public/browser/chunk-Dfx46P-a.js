import{$ as NM,$n as te$1,A as GD,An as ln$1,Bn as p,Cn as jc,D as Fc,Dn as kc,Dr as n,Dt as Tr,E as FD,Er as m,Et as Tm,Fn as nR,Gn as rN,Ht as Y,I as Ih,J as Lt,Jn as ri,Jt as Zo,Kn as rc,Kt as Z5,Ln as ns,Lt as Vl,M as He,Mn as m6,Nt as V,O as Fl,On as kw,Ot as U,P as IC,Pn as me$1,Pt as V0,Qn as se$1,Qt as _C,Sr as ze,St as Sr,Tn as jg,Tr as l$1,U as KR,Ut as Y5,V as K,Vn as pr,W as Ki,Wn as qp,X as Mh,Xn as sE,Xt as _3,Y as Me,Yn as s5,Yt as Zr,Z as Mm,_ as Cr,_n as iC,an as bh,at as Ol,br as z4,bt as Sd,c as Ai,ct as P,dr as we,et as Nc,f as Bl,gn as hw,hr as xe,ht as R,i as Ac,ir as vM,it as Oi,jn as lt$1,jt as Ul,lt as PM,mn as gc,mr as xc,n as $p,nr as us,nt as Oc,ot as Os,p as Bt,pn as gR,pr as x,q as Lr,qn as rg,qt as Zi,r as AM,rt as Oe,s as Ah,sr as vn$1,t as $$1,tt as Nh,u as As,un as fp,ut as Pc,vr as yw,w as EM,wn as je,wt as T,x as E$1,xn as j,xr as zD,y as D6,yn as ie,yr as z$1,zt as Wv}from"./main-YMKHSSWX.js";var rn=/* @__PURE__ */ new Set;var $;var It=(()=>{class a{_platform=p(Lr);_nonce=p(Ai,{optional:!0});_matchMedia;constructor(){this._matchMedia=this._platform.isBrowser&&window.matchMedia?window.matchMedia.bind(window):qn}matchMedia(t){return(this._platform.WEBKIT||this._platform.BLINK)&&Vn(t,this._nonce),this._matchMedia(t)}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();function Vn(a,n){if(!rn.has(a))try{$||($=document.createElement(`style`),n&&$.setAttribute(`nonce`,n),$.setAttribute(`type`,`text/css`),document.head.appendChild($)),$.sheet&&($.sheet.insertRule(`@media ${a.replace(/[{}]/g,``)} {body{ }}`,0),rn.add(a))}catch(t){console.error(t)}}function qn(a){return{matches:a===`all`||a===``,media:a,addListener:()=>{},removeListener:()=>{}}}var Xt=(()=>{class a{_mediaMatcher=p(It);_zone=p(K);_queries=/* @__PURE__ */ new Map;_destroySubject=new U;ngOnDestroy(){this._destroySubject.next(),this._destroySubject.complete()}isMatched(t){return sn($p(t)).some(o=>this._registerQuery(o).mql.matches)}observe(t){let o=sn($p(t)).map(s=>this._registerQuery(s).observable),i=ri(o);return i=vn$1(i.pipe(je(1)),i.pipe(IC(1),_C(0))),i.pipe(V(s=>{let r={matches:!1,breakpoints:{}};return s.forEach(({matches:d,query:b})=>{r.matches=r.matches||d,r.breakpoints[b]=d}),r}))}_registerQuery(t){if(this._queries.has(t))return this._queries.get(t);let e=this._mediaMatcher.matchMedia(t),i={observable:new R(s=>{let r=d=>this._zone.run(()=>s.next(d));return e.addListener(r),()=>{e.removeListener(r)}}).pipe(Zo(e),V(({matches:s})=>({query:t,matches:s})),Zr(this._destroySubject)),mql:e};return this._queries.set(t,i),i}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();function sn(a){return a.map(n=>n.split(`,`)).reduce((n,t)=>n.concat(t)).map(n=>n.trim())}var cn={XSmall:`(max-width: 599.98px)`,Small:`(min-width: 600px) and (max-width: 959.98px)`,Medium:`(min-width: 960px) and (max-width: 1279.98px)`,Large:`(min-width: 1280px) and (max-width: 1919.98px)`,XLarge:`(min-width: 1920px)`,Handset:`(max-width: 599.98px) and (orientation: portrait), (max-width: 959.98px) and (orientation: landscape)`,Tablet:`(min-width: 600px) and (max-width: 839.98px) and (orientation: portrait), (min-width: 960px) and (max-width: 1279.98px) and (orientation: landscape)`,Web:`(min-width: 840px) and (orientation: portrait), (min-width: 1280px) and (orientation: landscape)`,HandsetPortrait:`(max-width: 599.98px) and (orientation: portrait)`,TabletPortrait:`(min-width: 600px) and (max-width: 839.98px) and (orientation: portrait)`,WebPortrait:`(min-width: 840px) and (orientation: portrait)`,HandsetLandscape:`(max-width: 959.98px) and (orientation: landscape)`,TabletLandscape:`(min-width: 960px) and (max-width: 1279.98px) and (orientation: landscape)`,WebLandscape:`(min-width: 1280px) and (orientation: landscape)`};var Jt=`RUI|RES|VAL|RN|CC|CU|ESC|R|P|S|Q`;new RegExp(`\\b(${Jt})-\\d{2}\\b`,`g`);var dn=[`VAL`,`RN`,`RES`,`CC`,`RUI`];var Ha={R:`Requisito`,VAL:`Validación`,RN:`Regla de negocio`,RES:`Restricción`,CC:`Campo calculado`,RUI:`Regla de pantalla`,CU:`Caso de uso`,ESC:`Escenario`,P:`Pantalla`,S:`Supuesto`,Q:`Pregunta abierta`};var mn=a=>a.split(`-`)[0];var $n=new RegExp(`\\*\\*(.+?)\\*\\*|\\*(.+?)\\*|\\b(?:${Jt})-\\d{2}\\b`,`g`);function Hn(a){let n=(a??``).replace(new RegExp(`\\((\\b(?:${Jt})-\\d{2}\\b)\\)`,`g`),`$1`),t=[],e=0;for(let o of n.matchAll($n))o.index>e&&t.push({tipo:`texto`,texto:n.slice(e,o.index)}),o[1]!=null?t.push({tipo:`texto`,texto:o[1],negrita:!0}):o[2]!=null?t.push({tipo:`texto`,texto:o[2],cursiva:!0}):t.push({tipo:`ref`,id:o[0]}),e=o.index+o[0].length;return e<n.length&&t.push({tipo:`texto`,texto:n.slice(e)}),t}var Ka=a=>Hn(a).map(n=>n.tipo===`ref`?n.id:n.texto).join(``);var te=(a,n,t=n+`s`)=>`${a} ${a===1?n:t}`;var Za=a=>/[aeiouáéíóú]$/i.test(a)?a+`s`:a+`es`;var Wa=a=>(a??``).toLowerCase().normalize(`NFD`).replace(/[̀-ͯ]/g,``).replace(/^[^a-z0-9]+/,``).trim();function Kn(a){let n=2166136261;for(let t=0;t<a.length;t++)n^=a.charCodeAt(t),n=Math.imul(n,16777619);return(n>>>0).toString(16).padStart(8,`0`)}var ln=a=>Kn([].concat(a).map(n=>String(n).trim()).filter(Boolean).join(`
`));function Zn(a){return a.pantalla?a.pantalla:a.accion?`${a.entidad} \u203A ${a.accion}`:a.entidad??``}var ee=[`Crear`,`Leer`,`Modificar`,`Borrar`];var l=a=>a??[];var Mt=class{constructor(n){this.json=n;this.meta=n.meta,this.titulo=n.titulo;let t=e=>(e??``).split(/\n\s*\n/).map(o=>o.trim()).filter(Boolean);this.texto={resumen:t(n.resumen),problema:t(n.problema)},this.actores=n.actores.map(e=>m(l$1({},e),{puede:l(e.puede)})),this.requisitos=n.requisitos.map(e=>m(l$1({},e),{tipo:`R`})),this.vista=n.vista??{};for(let e of n.datos.entidades){let o={nombre:e.nombre,descripcion:e.descripcion??``,campos:e.campos.map(i=>Wn(i,e.nombre)),relaciones:l(e.relaciones).map(i=>({verbo:i.verbo,card:i.cardinalidad,destino:i.destino})),restricciones:l(e.restricciones).map(i=>dt(i,{entidad:e.nombre})),calculados:l(e.calculados).map(i=>m(l$1({},dt(i,{entidad:e.nombre})),{campo:i.texto}))};this.entidades.push(o);for(let i of l(e.operaciones)){let s=i.envia;this.acciones.push({key:`${e.nombre}.${i.nombre}`,entidad:e.nombre,nombre:i.nombre,actor:i.actor??``,actores:i.noSePermite===void 0?i.actores:[],requisitos:l(i.requisitos),enviaCampos:l(s?.campos),enviaNota:s?.nota??``,tieneEnvia:!!s,alcance:i.alcance??``,no:i.noSePermite,implicita:!1,valida:l(i.valida).map(r=>dt(r,{entidad:e.nombre,accion:i.nombre})),hace:l(i.hace).map(r=>dt(r,{entidad:e.nombre,accion:i.nombre})),raw:i})}}this.estados=l(n.estados).map(e=>({entidad:e.entidad,trans:e.transiciones.map(o=>({from:o.desde,to:o.hasta,label:o.etiqueta??``,guard:o.guarda??``})),raw:e})),this.diagramas={entidades:l(n.datos.diagramas).map(e=>({nombre:e.nombre,items:e.entidades})),pantallas:l(n.pantallas.diagramas).map(e=>({nombre:e.nombre,items:e.pantallas}))},this.casos=n.casosUso.map(e=>{let o=l(e.alternativas).map(ne),i=l(e.pasos).map(ne);i.forEach(s=>{/^\d+$/.test(s.n)&&o.some(r=>parseInt(r.n,10)===parseInt(s.n,10))&&(s.n+=`a`)});for(let s of l(e.escenarios))this.escenarios.push({id:s.id,tipo:`ESC`,nombre:s.nombre,caso:e.id,tipoEsc:s.tipo,prueba:l(s.prueba),partida:s.partida??``,pasos:l(s.pasos).map(ne),espera:l(s.espera).map(r=>({n:``,text:r.texto,llevaA:r.pantalla??null,rules:[],accion:null,ocurreEn:null,esAccion:!1})),raw:s});return{id:e.id,tipo:`CU`,nombre:e.nombre,actor:e.actor,actores:e.actores,requisitos:l(e.requisitos),pantallas:l(e.pantallas),pasos:i,alternativas:o,raw:m(l$1({},e),{escenarios:void 0})}}),this.pantallas=n.pantallas.lista.map(e=>{let o=bn(e.filas),i=l(e.pestanas).map(s=>({nombre:s.nombre,filas:bn(s.filas)}));return{id:e.id,tipo:`P`,nombre:e.nombre,dialogo:e.dialogo??null,sistema:e.sistema??null,datos:l(e.datos),filas:i.length?[...o,...i[0].filas]:o,filasComunes:o,pestanas:i,ui:l(e.ui).map(s=>dt(s,{pantalla:e.id})),acciones:l(e.acciones).map(s=>({entidad:s.entidad,nombre:s.nombre,cuando:s.cuando})),affs:l(e.affordances).map(s=>({nombre:s.nombre,campo:!!s.campo,extra:s.detalle??``,destino:s.destino??null})),conBoceto:!!(e.filas||e.pestanas),raw:m(l$1({},e),{ui:void 0})}}),this.supuestos=l(n.supuestos).map(e=>m(l$1({},e),{tipo:`S`})),this.preguntas=l(n.preguntas).map(e=>m(l$1({},e),{tipo:`Q`})),this.indexar()}json;meta;titulo;texto;actores;requisitos;entidades=[];acciones=[];reglas=[];estados;diagramas;casos;escenarios=[];pantallas;supuestos;preguntas;vista;byId={};revisables=/* @__PURE__ */ new Map;indexar(){this.requisitos.forEach(n=>this.byId[n.id]=n),this.reglas.push(...this.entidades.flatMap(n=>[...n.restricciones,...n.calculados]),...this.acciones.flatMap(n=>[...n.valida,...n.hace]),...this.pantallas.flatMap(n=>n.ui)),this.reglas.forEach(n=>this.byId[n.id]=n),this.casos.forEach(n=>this.byId[n.id]=n),this.escenarios.forEach(n=>this.byId[n.id]=n),this.supuestos.forEach(n=>this.byId[n.id]=n),this.preguntas.forEach(n=>this.byId[n.id]=n),this.pantallas.forEach(n=>this.byId[n.id]=n),this.construirRevisables()}get CRUD(){return ee}entidad=n=>this.entidades.find(t=>t.nombre===n);pantalla=n=>this.byId[n]?.tipo===`P`?this.byId[n]:void 0;caso=n=>this.byId[n]?.tipo===`CU`?this.byId[n]:void 0;escenario=n=>this.byId[n]?.tipo===`ESC`?this.byId[n]:void 0;regla=n=>{let t=this.byId[n];return t&&dn.includes(t.tipo)?t:void 0};requisito=n=>this.byId[n]?.tipo===`R`?this.byId[n]:void 0;accion=(n,t)=>this.acciones.find(e=>e.entidad===n&&e.nombre===t);accionesDe=n=>this.acciones.filter(t=>t.entidad===n);operacionesDe(n){return[...ee.map(t=>this.accion(n,t)??{entidad:n,nombre:t,key:`${n}.${t}`,implicita:!0,valida:[],hace:[],requisitos:[],actor:``,actores:[],alcance:``,enviaCampos:[],enviaNota:``,tieneEnvia:!1,raw:null}),...this.accionesDe(n).filter(t=>!ee.includes(t.nombre))]}accionDeRegla=n=>n.accion&&n.entidad?this.accion(n.entidad,n.accion):void 0;escenariosDe=n=>this.escenarios.filter(t=>t.caso===n);escenariosDeRegla=n=>this.escenarios.filter(t=>t.prueba.includes(n));campoMencionado(n,t){return this.entidad(n)?.campos.find(e=>e.nombre===t)??{entidad:n,nombre:t,tipo:``,mods:[],nota:``,obligatorio:!1,calculado:!1,raw:{nombre:t}}}reglasDe=(n,t)=>this.reglas.filter(e=>e.entidad===n&&(!t||e.campo===t));reglasExtraDe=(n,t)=>this.reglasDe(n,t.nombre).filter(e=>!t.nota.includes(e.id));campoDeEstado(n){let t=this.estados.find(s=>s.entidad===n),e=this.entidad(n);if(!t||!e)return null;let o=s=>s.trim().normalize(`NFD`).replace(/[̀-ͯ]/g,``).toUpperCase(),i=[...new Set(t.trans.flatMap(s=>[s.from,s.to]).filter(s=>s!==`[*]`).map(o))].sort().join();return e.campos.find(s=>s.raw.tipo===`enum`&&[...new Set(l(s.raw.valores).map(o))].sort().join()===i)?.nombre??null}casosDeReq=n=>this.casos.filter(t=>t.requisitos.includes(n));accionesDeReq=n=>this.acciones.filter(t=>t.requisitos.includes(n));reglasDeReq=n=>this.reglas.filter(t=>t.requisitos.includes(n));casosDePantalla=n=>this.casos.filter(t=>t.pantallas.includes(n));breadboard(){return this.pantallas}accionesDePantalla(n){let t=/* @__PURE__ */ new Map;for(let e of this.pantalla(n)?.acciones??[]){let o=this.accion(e.entidad,e.nombre);if(!o)continue;let i=t.get(o.key)??t.set(o.key,{operacion:o,cuando:[]}).get(o.key);i.cuando.includes(e.cuando)||i.cuando.push(e.cuando)}return[...t.values()]}datosDePantalla(n){let t=this.pantalla(n)?.datos??[],e=t.length?t:this.accionesDePantalla(n).map(({operacion:o})=>o.entidad);return[...new Set(e)].map(o=>this.entidad(o)).filter(o=>!!o)}pendienteDePantalla(n){let t=this.pantalla(n)?.nombre;return[...this.supuestos,...this.preguntas].filter(e=>e.texto.includes(n)||t&&e.texto.includes(t))}ruleOwner=n=>Zn(n);actoresDe(n){return n.flatMap(t=>this.actores.find(e=>e.nombre===t)??[])}casosDeActor(n){let t=new Set(l(this.actores.find(e=>e.nombre===n)?.puede).filter(e=>this.byId[e]?.tipo===`CU`));return this.casos.filter(e=>e.actores.includes(n)||t.has(e.id))}puedeLibreDeActor(n){return l(this.actores.find(t=>t.nombre===n)?.puede).filter(t=>!this.byId[t])}operacionesSueltasDeActor(n){let t=new Set(this.casosDeActor(n).flatMap(e=>e.pasos.filter(o=>o.accion).map(o=>`${o.accion.entidad}.${o.accion.nombre}`)));return this.acciones.filter(e=>e.actores.includes(n)&&!t.has(e.key))}coberturaDeReq(n){return{casos:this.casosDeReq(n),operaciones:this.accionesDeReq(n),reglas:this.reglasDeReq(n)}}requisitosSinCubrir(){return this.requisitos.filter(n=>{if(n.prioridad!==`imprescindible`)return!1;let t=this.coberturaDeReq(n.id);return!t.casos.length&&!t.operaciones.length&&!t.reglas.length})}reglasDeTipo(n){return this.reglas.filter(t=>t.tipo===n)}operacionesPermitidasDe(n){return this.operacionesDe(n).filter(t=>!t.no&&!t.implicita)}diagramasDe(n){let t=n===`entidades`?`entidad`:`pantalla`,e=n===`entidades`?`entidades`:`pantallas`,o=n===`entidades`?this.entidades.map(r=>r.nombre):this.breadboard().map(r=>r.id),i=this.diagramas[n];if(!i.length)return[{nombre:`Todas las ${e}`,items:o,faltan:[],completo:!0,sub:te(o.length,t,e)}];let s=new Set(o);return i.map(r=>{let d=r.items.filter(b=>s.has(b));return{nombre:r.nombre,items:d,faltan:r.items.filter(b=>!s.has(b)),completo:!1,sub:te(d.length,t,e)}})}construirRevisables(){let n=this.revisables,t=(r,d,b,u=[])=>n.set(r,{key:r,que:d,huella:ln(JSON.stringify(b)),hijos:u.filter(H=>!!H)}),e=r=>n.get(r)?.huella??r;this.texto.resumen.length&&t(`seccion:Resumen`,`el texto de «Qué es»`,this.texto.resumen),this.texto.problema.length&&t(`seccion:Problema`,`el texto de «Qué duele hoy»`,this.texto.problema),this.actores.forEach(r=>t(`actor:${r.nombre}`,`el actor ${r.nombre}: nombre, descripci\xF3n y rol (no sus casos de uso)`,m(l$1({},r),{puede:void 0}))),this.requisitos.forEach(r=>t(r.id,`el requisito ${r.id}: texto y prioridad (no lo que lo cubre)`,[r.texto,r.prioridad]));let o={VAL:`condición, campo, mensaje y ejemplo`,RES:`condición, mensaje, ejemplo y campo`,CC:`cuándo, cálculo y ejemplo`,RN:`lo que hace el sistema y su ejemplo`,RUI:`lo que cambia en la vista`};this.reglas.forEach(r=>t(r.id,`${r.id}: ${o[r.tipo]??`su texto`}`,r.raw));let i=new Map(this.json.datos.entidades.map(r=>[r.nombre,r]));this.entidades.forEach(r=>{let d=this.operacionesDe(r.nombre);d.forEach(u=>t(`accion:${u.key}`,u.implicita||u.no?`que ${u.entidad} \xB7 ${u.nombre} no se permite${u.no?` (y su motivo)`:``}`:`la operaci\xF3n ${u.entidad} \xB7 ${u.nombre}: actor, qu\xE9 env\xEDa, alcance y requisitos (no sus validaciones ni reglas)`,u.implicita?`no se permite`:m(l$1({},u.raw),{actores:void 0,valida:void 0,hace:void 0}),[...u.valida,...u.hace].map(H=>H.id)));let b=i.get(r.nombre);t(`entidad:${r.nombre}`,`la entidad ${r.nombre}: descripci\xF3n, campos y relaciones (no sus reglas ni operaciones)`,{nombre:b?.nombre,descripcion:b?.descripcion,campos:b?.campos,relaciones:b?.relaciones},[...r.restricciones.map(u=>u.id),...r.calculados.map(u=>u.id),...d.map(u=>`accion:${u.key}`)])}),this.estados.forEach(r=>t(`estados:${r.entidad}`,`los estados de ${r.entidad} y sus transiciones`,r.raw)),this.pantallas.forEach(r=>t(r.id,`la pantalla ${r.id}: qu\xE9 hay, d\xF3nde, pesta\xF1as, datos y ad\xF3nde lleva cada bot\xF3n y qu\xE9 acciones declara y cu\xE1ndo (no sus RUI ni las validaciones y reglas de esas operaciones)`,r.raw,r.ui.map(d=>d.id))),this.escenarios.forEach(r=>t(r.id,`el escenario ${r.id}: partida, pasos, lo que se espera y lo que prueba`,un(r.raw))),this.casos.forEach(r=>{let d=[...new Set([...r.pantallas,...r.pasos.map(b=>b.llevaA),...r.alternativas.map(b=>b.llevaA)].filter(b=>!!b))];t(`flujo:${r.id}`,`el dibujo del flujo de ${r.id}`,[m(l$1({},r.raw),{actores:void 0}),...d.map(e)]),t(r.id,`el caso de uso ${r.id}: actor, pantallas, pasos, alternativas y operaciones que dispara (no sus reglas ni escenarios)`,un(r.raw),[`flujo:${r.id}`,...this.escenariosDe(r.id).map(b=>b.id)])}),this.diagramas.entidades.length||t(`diagrama:entidades`,`el diagrama completo de entidades: que no falte ni sobre nada y que las relaciones tengan sentido`,this.entidades.map(r=>e(`entidad:${r.nombre}`))),this.diagramas.entidades.forEach(r=>t(`diagrama:entidades/${r.nombre}`,`el diagrama \xAB${r.nombre}\xBB: qu\xE9 entra en \xE9l y c\xF3mo se ve`,[r.nombre,...r.items,...r.items.map(d=>e(`entidad:${d}`))]));let s=this.pantallas.map(r=>[r.id,r.affs]);this.diagramas.pantallas.length||t(`diagrama:pantallas`,`el diagrama completo de pantallas: que no falte ni sobre nada`,[s,...this.pantallas.map(r=>e(r.id))]),this.diagramas.pantallas.forEach(r=>t(`diagrama:pantallas/${r.nombre}`,`el diagrama \xAB${r.nombre}\xBB: qu\xE9 entra en \xE9l y c\xF3mo se ve`,[r.nombre,...r.items,s,...r.items.map(e)]))}};function dt(a,n){return m(l$1({id:a.id,tipo:mn(a.id),texto:a.texto,ejemplos:l(a.ejemplos),requisitos:l(a.requisitos),campo:a.campo,mensaje:a.mensaje,cuando:a.cuando,calculo:a.calculo},n),{raw:a})}function Wn(a,n){let t=a.tipo===`enum`?`enum(${l(a.valores).join(`, `)})`:a.tipo+(a.tamano!=null?`(${a.tamano})`:``),e=[a.obligatorio&&`obligatorio`,a.calculado&&`calculado`,a.autogenerado&&`autogenerado`,a.unico&&`único`,...l(a.condiciones)].filter(o=>!!o);return{entidad:n,nombre:a.nombre,tipo:t,mods:e,nota:a.nota??``,obligatorio:!!a.obligatorio,calculado:!!a.calculado,raw:a}}function un(a){let n$1=e=>e?.map(r=>{var d=r,{ocurreEn:o,esAccion:i}=d;return n(d,[`ocurreEn`,`esAccion`])}),t=a;return m(l$1({},t),{actores:void 0,pasos:n$1(t.pasos),alternativas:n$1(t.alternativas)})}function ne(a){return{n:a.n,text:a.texto,llevaA:a.pantalla??null,rules:l(a.reglas),accion:a.operacion?{entidad:a.operacion.entidad,nombre:a.operacion.operacion}:null,ocurreEn:a.ocurreEn??null,esAccion:!!a.esAccion}}function bn(a){return l(a).map(n=>n.map(t=>t.map(e=>m(l$1({},e),{textos:l(e.textos),alto:e.alto??0,destino:e.destino??void 0}))))}function Xa(a){return a.pestanas.length?a.pestanas.map(n=>m(l$1({},a),{pestana:n.nombre,filas:[...a.filasComunes.map(t=>t.map(e=>e.map(o=>o.tipo===`pestanas`?m(l$1({},o),{activa:Math.max(0,o.textos.indexOf(n.nombre))}):o))),...n.filas]})):[a]}var Ct=class a{http=p(us);getSpec(){return _3(()=>D6(`spec.json`))}version(){return iC(this.http.get(D6(`spec`,`version`)))}static ɵfac=function(t){return new(t||a)};static ɵprov=x({token:a,factory:a.ɵfac,providedIn:`root`})};var Gn=2e3;var pn=class a{api=p(Ct);recurso=this.api.getSpec();modelo=ln$1({source:()=>this.recurso.hasValue()?this.recurso.value()??null:void 0,computation:(n,t)=>n===void 0?t?.value??null:n?new Mt(n):null}).asReadonly();versionConocida=null;recargaPendiente=!0;consultando=!1;generacion=0;constructor(){this.comprobarVersion();let n=setInterval(()=>{this.comprobarVersion()},Gn);p(ie).onDestroy(()=>clearInterval(n))}anotarVersion(n){this.versionConocida=n,this.generacion++}async comprobarVersion(){if(this.consultando)return;this.consultando=!0;let n=this.generacion;try{let{version:t}=await this.api.version();if(n!==this.generacion)return;let e=this.versionConocida!==null&&t!==this.versionConocida;this.versionConocida=t,(e||this.recurso.status()===`error`)&&(this.recargaPendiente=!0),this.recargaPendiente&&this.recurso.reload()&&(this.recargaPendiente=!1)}catch{}finally{this.consultando=!1}}get m(){let n=this.modelo();if(!n)throw new Error(`La especificación aún no se ha cargado`);return n}static ɵfac=function(t){return new(t||a)};static ɵprov=x({token:a,factory:a.ɵfac,providedIn:`root`})};var Yn=[`*`];function Qn(a,n){a&1&&(gc(0,`mat-icon`,4),nR(1),bh()),a&2&&(Wv(),sE(n))}function Xn(a,n){if(a&1&&(Pc(0),vM(1,Qn,2,1,`mat-icon`,4)),a&2){let t,e=AM();Wv(),EM((t=e.iconoFinal())?1:-1,t)}}function Jn(a,n){if(a&1&&(gc(0,`a`,5),GD(1,6),bh()),a&2){let t=AM(),e=PM(1);Nh(t.clases()),zD(`routerLink`,n)(`queryParams`,t.parametros()),Sr(`title`,t.titulo()),Wv(),zD(`ngTemplateOutlet`,e)}}function ta(a,n){if(a&1&&(gc(0,`button`,7),GD(1,6),bh()),a&2){let t=AM(),e=PM(1);Nh(t.clases()),Sr(`title`,t.titulo()),Wv(),zD(`ngTemplateOutlet`,e)}}function ea(a,n){if(a&1&&(gc(0,`span`),GD(1,6),bh()),a&2){let t=AM(),e=PM(1);Nh(t.clases()),Sr(`title`,t.titulo()),Wv(),zD(`ngTemplateOutlet`,e)}}var fn=class a{tono=ns(`neutro`);mono=ns(!1,{transform:Oe});forma=ns(`rectangulo`);tamano=ns(`normal`);invertido=ns(!1,{transform:Oe});contorno=ns(!1,{transform:Oe});tachado=ns(!1,{transform:Oe});iconoFinal=ns();titulo=ns();enlace=ns();parametros=ns();pulsable=ns(!1,{transform:Oe});clases=ze(()=>({"c-chip":!0,[`c-chip--${this.tono()}`]:!0,"c-chip--mono":this.mono(),"c-chip--pildora":this.forma()===`pildora`,"c-chip--pequeno":this.tamano()===`pequeno`,"c-chip--grande":this.tamano()===`grande`,"c-chip--contorno":this.contorno(),"c-chip--invertido":this.invertido(),"c-chip--tachado":this.tachado()}));static ɵfac=function(t){return new(t||a)};static ɵcmp=Bt({type:a,selectors:[[`mlt-chip`]],inputs:{tono:[1,`tono`],mono:[1,`mono`],forma:[1,`forma`],tamano:[1,`tamano`],invertido:[1,`invertido`],contorno:[1,`contorno`],tachado:[1,`tachado`],iconoFinal:[1,`iconoFinal`],titulo:[1,`titulo`],enlace:[1,`enlace`],parametros:[1,`parametros`],pulsable:[1,`pulsable`]},ngContentSelectors:Yn,decls:5,vars:1,consts:[[`contenido`,``],[3,`class`,`routerLink`,`queryParams`],[`type`,`button`,3,`class`],[3,`class`],[1,`c-chip__icono`],[3,`routerLink`,`queryParams`],[3,`ngTemplateOutlet`],[`type`,`button`]],template:function(t,e){if(t&1&&(kc(),FD(0,Xn,2,1,`ng-template`,null,0,gR),vM(2,Jn,2,6,`a`,1)(3,ta,2,4,`button`,2)(4,ea,2,4,`span`,3)),t&2){let o;Wv(2),EM((o=e.enlace())?2:e.pulsable()?3:4,o)}},dependencies:[rN,Ol,m6],styles:[`.c-chip[_ngcontent-%COMP%]{--%NS%chip-font-family: var(--%NS%mlt-sys-font-default);--%NS%chip-font-family-mono: var(--%NS%mlt-sys-font-monospace);--%NS%chip-font-size-normal: var(--%NS%mlt-sys-font-size-3);--%NS%chip-font-size-pequeno: var(--%NS%mlt-sys-font-size-1);--%NS%chip-font-weight: var(--%NS%mlt-sys-font-weight-semibold);--%NS%chip-line-height: var(--%NS%mlt-sys-line-height-tight);--%NS%chip-padding-vertical-normal: var(--%NS%mlt-sys-padding-1);--%NS%chip-padding-horizontal-normal: var(--%NS%mlt-sys-padding-3);--%NS%chip-padding-horizontal-pequeno: var(--%NS%mlt-sys-padding-1);--%NS%chip-border-radius-rectangulo: var(--%NS%mlt-sys-border-radius-4);--%NS%chip-border-radius-pequeno: var(--%NS%mlt-sys-border-radius-2);--%NS%chip-border-radius-pildora: var(--%NS%mlt-sys-border-radius-8);--%NS%chip-border-width: var(--%NS%mlt-sys-border-width-fino);--%NS%chip-vertical-align: var(--%NS%mlt-sys-width-1);--%NS%chip-desplazamiento-hover: calc(-1 * var(--%NS%mlt-sys-width-1));--%NS%chip-transicion: var(--%NS%mlt-sys-transicion-rapida);--%NS%chip-color-invertido: var(--%NS%mlt-sys-tono-neutro-sobre-fuerte);--%NS%chip-hover-color: var(--%NS%mlt-sys-color-blanco-9);--%NS%chip-hover-color-invertido: var(--%NS%mlt-sys-color-pizarra-1);--%NS%chip-hover-porcentaje-fondo: 70%;--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-neutro-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-neutro-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-neutro-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-neutro-fuerte);--%NS%chip-privateState-hover-porcentaje-fondo: 100%;--%NS%chip-privateState-hover-color: var(--%NS%chip-hover-color);--%NS%chip-privateState-font-family: var(--%NS%chip-font-family);--%NS%chip-privateState-font-size: var(--%NS%chip-font-size-normal);--%NS%chip-privateState-font-weight: var(--%NS%chip-font-weight);--%NS%chip-privateState-border-width: var(--%NS%chip-border-width);--%NS%chip-privateState-padding-vertical: var(--%NS%chip-padding-vertical-normal);--%NS%chip-privateState-padding-horizontal: var(--%NS%chip-padding-horizontal-normal);--%NS%chip-privateState-border-radius: var(--%NS%chip-border-radius-rectangulo);--%NS%chip-privateState-text-decoration: none;--%NS%chip-privateState-cursor: default;--%NS%chip-privateState-desplazamiento: 0;display:inline-block;font-family:var(--%NS%chip-privateState-font-family);font-size:var(--%NS%chip-privateState-font-size);font-weight:var(--%NS%chip-sobrio-font-weight, var(--%NS%chip-privateState-font-weight));line-height:var(--%NS%chip-line-height);padding:var(--%NS%chip-sobrio-padding, var(--%NS%chip-privateState-padding-vertical) var(--%NS%chip-privateState-padding-horizontal));border-width:var(--%NS%chip-privateState-border-width);border-style:solid;border-color:var(--%NS%chip-sobrio-caja, var(--%NS%chip-privateState-borde));border-radius:var(--%NS%chip-privateState-border-radius);background-color:var(--%NS%chip-sobrio-caja, color-mix(in srgb, var(--%NS%chip-privateState-fondo) var(--%NS%chip-privateState-hover-porcentaje-fondo), var(--%NS%chip-privateState-hover-color)));color:var(--%NS%chip-privateState-texto);white-space:nowrap;vertical-align:var(--%NS%chip-vertical-align);text-decoration:var(--%NS%chip-privateState-text-decoration);cursor:var(--%NS%chip-privateState-cursor);transform:translateY(var(--%NS%chip-privateState-desplazamiento));transition:transform var(--%NS%chip-transicion),background-color var(--%NS%chip-transicion)}.c-chip--mono[_ngcontent-%COMP%]{--%NS%chip-privateState-font-family: var(--%NS%chip-font-family-mono)}.c-chip--pildora[_ngcontent-%COMP%]{--%NS%chip-privateState-border-radius: var(--%NS%chip-border-radius-pildora)}.c-chip--pequeno[_ngcontent-%COMP%]{--%NS%chip-privateState-font-size: var(--%NS%chip-font-size-pequeno);--%NS%chip-privateState-padding-vertical: 0;--%NS%chip-privateState-padding-horizontal: var(--%NS%chip-padding-horizontal-pequeno);--%NS%chip-privateState-border-radius: var(--%NS%chip-border-radius-pequeno)}.c-chip--tachado[_ngcontent-%COMP%]{--%NS%chip-privateState-text-decoration: line-through}.c-chip[_ngcontent-%COMP%]:is(a,button){--%NS%chip-privateState-cursor: pointer}.c-chip[_ngcontent-%COMP%]:is(a,button):hover{--%NS%chip-privateState-hover-porcentaje-fondo: var(--%NS%chip-hover-porcentaje-fondo);--%NS%chip-privateState-desplazamiento: var(--%NS%chip-desplazamiento-hover)}`,`[_nghost-%COMP%]{--%NS%chip-ancho: auto;--%NS%chip-text-align: inherit}.c-chip[_ngcontent-%COMP%]{--%NS%chip-icono-size: var(--%NS%mlt-sys-icon-size-1);--%NS%chip-icono-margin-left: var(--%NS%mlt-sys-margin-2);--%NS%chip-icono-opacity: var(--%NS%mlt-sys-opacity-fuera);--%NS%chip-font-size-grande: var(--%NS%mlt-sys-font-size-6);--%NS%chip-font-weight-grande: var(--%NS%mlt-sys-font-weight-bold);--%NS%chip-padding-vertical-grande: var(--%NS%mlt-sys-padding-5);--%NS%chip-padding-horizontal-grande: var(--%NS%mlt-sys-padding-8);--%NS%chip-border-width-grande: var(--%NS%mlt-sys-border-width-medio);--%NS%chip-color-contorno-texto: var(--%NS%mlt-sys-color-pizarra-1);--%NS%chip-color-contorno-fondo: var(--%NS%mlt-sys-color-blanco-9);box-sizing:border-box;width:var(--%NS%chip-ancho);text-align:var(--%NS%chip-text-align)}.c-chip--acento[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-acento-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-acento-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-acento-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-acento-fuerte)}.c-chip--peligro[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-peligro-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-peligro-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-peligro-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-peligro-fuerte)}.c-chip--exito[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-exito-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-exito-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-exito-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-exito-fuerte)}.c-chip--aviso[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-aviso-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-aviso-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-aviso-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-aviso-fuerte)}.c-chip--oscuro[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%mlt-sys-tono-oscuro-texto);--%NS%chip-privateState-fondo: var(--%NS%mlt-sys-tono-oscuro-fondo);--%NS%chip-privateState-borde: var(--%NS%mlt-sys-tono-oscuro-borde);--%NS%chip-privateState-fuerte: var(--%NS%mlt-sys-tono-oscuro-fuerte)}.c-chip--grande[_ngcontent-%COMP%]{--%NS%chip-privateState-font-size: var(--%NS%chip-font-size-grande);--%NS%chip-privateState-font-weight: var(--%NS%chip-font-weight-grande);--%NS%chip-privateState-padding-vertical: var(--%NS%chip-padding-vertical-grande);--%NS%chip-privateState-padding-horizontal: var(--%NS%chip-padding-horizontal-grande);--%NS%chip-privateState-border-width: var(--%NS%chip-border-width-grande)}.c-chip--contorno[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%chip-color-contorno-texto);--%NS%chip-privateState-fondo: var(--%NS%chip-color-contorno-fondo);--%NS%chip-privateState-borde: var(--%NS%chip-privateState-fuerte)}.c-chip--invertido[_ngcontent-%COMP%]{--%NS%chip-privateState-texto: var(--%NS%chip-color-invertido);--%NS%chip-privateState-fondo: var(--%NS%chip-privateState-fuerte);--%NS%chip-privateState-borde: var(--%NS%chip-privateState-fuerte);--%NS%chip-privateState-hover-color: var(--%NS%chip-hover-color-invertido)}.c-chip__icono[_ngcontent-%COMP%]{display:var(--%NS%chip-sobrio-icono, inline-block);width:var(--%NS%chip-icono-size);height:var(--%NS%chip-icono-size);margin-left:var(--%NS%chip-icono-margin-left);font-size:var(--%NS%chip-icono-size);opacity:var(--%NS%chip-icono-opacity);vertical-align:middle}a.c-chip[_ngcontent-%COMP%]{color:var(--%NS%chip-sobrio-enlace-color, var(--%NS%chip-privateState-texto));font-size:var(--%NS%chip-sobrio-enlace-font-size, var(--%NS%chip-privateState-font-size));text-decoration:var(--%NS%chip-sobrio-enlace-decoration, var(--%NS%chip-privateState-text-decoration));text-underline-offset:var(--%NS%mlt-sys-width-2)}`]})};function mt(a){return a.buttons===0||a.detail===0}function lt(a){let n=a.touches&&a.touches[0]||a.changedTouches&&a.changedTouches[0];return!!n&&n.identifier===-1&&(n.radiusX==null||n.radiusX===1)&&(n.radiusY==null||n.radiusY===1)}var ut;function hn(){if(ut==null&&typeof window<`u`)try{window.addEventListener(`test`,null,Object.defineProperty({},"passive",{get:()=>ut=!0}))}finally{ut=ut||!1}return ut}function tt(a){return hn()?a:!!a.capture}var vn=new E$1(`cdk-input-modality-detector-options`);var gn={ignoreKeys:[18,17,224,91,16]};var yn=650;var ae={passive:!0,capture:!0};var _n=(()=>{class a{_platform=p(Lr);_listenerCleanups;modalityDetected;modalityChanged;get mostRecentModality(){return this._modality.value}_mostRecentTarget=null;_modality=new we(null);_options;_lastTouchMs=0;_onKeydown=t=>{this._options?.ignoreKeys?.some(e=>e===t.keyCode)||(this._modality.next(`keyboard`),this._mostRecentTarget=Fl(t))};_onMousedown=t=>{Date.now()-this._lastTouchMs<yn||(this._modality.next(mt(t)?`keyboard`:`mouse`),this._mostRecentTarget=Fl(t))};_onTouchstart=t=>{if(lt(t)){this._modality.next(`keyboard`);return}this._lastTouchMs=Date.now(),this._modality.next(`touch`),this._mostRecentTarget=Fl(t)};constructor(){let t=p(K),e=p(j),o=p(vn,{optional:!0});if(this._options=l$1(l$1({},gn),o),this.modalityDetected=this._modality.pipe(IC(1)),this.modalityChanged=this.modalityDetected.pipe(jg()),this._platform.isBrowser){let i=p(He).createRenderer(null,null);this._listenerCleanups=t.runOutsideAngular(()=>[i.listen(e,`keydown`,this._onKeydown,ae),i.listen(e,`mousedown`,this._onMousedown,ae),i.listen(e,`touchstart`,this._onTouchstart,ae)])}}ngOnDestroy(){this._modality.complete(),this._listenerCleanups?.forEach(t=>t())}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var bt=(function(a){return a[a.IMMEDIATE=0]=`IMMEDIATE`,a[a.EVENTUAL=1]=`EVENTUAL`,a})(bt||{});var xn=new E$1(`cdk-focus-monitor-default-options`);var Dt=tt({passive:!0,capture:!0});var oe=(()=>{class a{_ngZone=p(K);_platform=p(Lr);_inputModalityDetector=p(_n);_origin=null;_lastFocusOrigin=null;_windowFocused=!1;_windowFocusTimeoutId;_originTimeoutId;_originFromTouchInteraction=!1;_elementInfo=/* @__PURE__ */ new Map;_monitoredElementCount=0;_rootNodeFocusListenerCount=/* @__PURE__ */ new Map;_detectionMode;_windowFocusListener=()=>{this._windowFocused=!0,this._windowFocusTimeoutId=setTimeout(()=>this._windowFocused=!1)};_document=p(j);_stopInputModalityDetector=new U;constructor(){let t=p(xn,{optional:!0});this._detectionMode=t?.detectionMode||bt.IMMEDIATE}_rootNodeFocusAndBlurListener=t=>{let e=Fl(t);for(let o=e;o;o=o.parentElement)t.type===`focus`?this._onFocus(t,o):this._onBlur(t,o)};monitor(t,e=!1){let o=hw(t);if(!this._platform.isBrowser||o.nodeType!==1)return T();let i=z4(o)||this._document,s=this._elementInfo.get(o);if(s)return e&&(s.checkChildren=!0),s.subject;let r={checkChildren:e,subject:new U,rootNode:i};return this._elementInfo.set(o,r),this._registerGlobalListeners(r),r.subject}stopMonitoring(t){let e=hw(t),o=this._elementInfo.get(e);o&&(o.subject.complete(),this._setClasses(e),this._elementInfo.delete(e),this._removeGlobalListeners(o))}focusVia(t,e,o){let i=hw(t);i===this._document.activeElement?this._getClosestElementsInfo(i).forEach(([r,d])=>this._originChanged(r,e,d)):(this._setOrigin(e),typeof i.focus==`function`&&i.focus(o))}ngOnDestroy(){this._elementInfo.forEach((t,e)=>this.stopMonitoring(e))}_getWindow(){return this._document.defaultView||window}_getFocusOrigin(t){return this._origin?this._originFromTouchInteraction?this._shouldBeAttributedToTouch(t)?`touch`:`program`:this._origin:this._windowFocused&&this._lastFocusOrigin?this._lastFocusOrigin:t&&this._isLastInteractionFromInputLabel(t)?`mouse`:`program`}_shouldBeAttributedToTouch(t){return this._detectionMode===bt.EVENTUAL||!!t?.contains(this._inputModalityDetector._mostRecentTarget)}_setClasses(t,e){t.classList.toggle(`cdk-focused`,!!e),t.classList.toggle(`cdk-touch-focused`,e===`touch`),t.classList.toggle(`cdk-keyboard-focused`,e===`keyboard`),t.classList.toggle(`cdk-mouse-focused`,e===`mouse`),t.classList.toggle(`cdk-program-focused`,e===`program`)}_setOrigin(t,e=!1){this._ngZone.runOutsideAngular(()=>{if(this._origin=t,this._originFromTouchInteraction=t===`touch`&&e,this._detectionMode===bt.IMMEDIATE){clearTimeout(this._originTimeoutId);let o=this._originFromTouchInteraction?yn:1;this._originTimeoutId=setTimeout(()=>this._origin=null,o)}})}_onFocus(t,e){let o=this._elementInfo.get(e),i=Fl(t);!o||!o.checkChildren&&e!==i||this._originChanged(e,this._getFocusOrigin(i),o)}_onBlur(t,e){let o=this._elementInfo.get(e);!o||o.checkChildren&&t.relatedTarget instanceof Node&&e.contains(t.relatedTarget)||(this._setClasses(e),this._emitOrigin(o,null))}_emitOrigin(t,e){t.subject.observers.length&&this._ngZone.run(()=>t.subject.next(e))}_registerGlobalListeners(t){if(!this._platform.isBrowser)return;let e=t.rootNode,o=this._rootNodeFocusListenerCount.get(e)||0;o||this._ngZone.runOutsideAngular(()=>{e.addEventListener(`focus`,this._rootNodeFocusAndBlurListener,Dt),e.addEventListener(`blur`,this._rootNodeFocusAndBlurListener,Dt)}),this._rootNodeFocusListenerCount.set(e,o+1),++this._monitoredElementCount===1&&(this._ngZone.runOutsideAngular(()=>{this._getWindow().addEventListener(`focus`,this._windowFocusListener)}),this._inputModalityDetector.modalityDetected.pipe(Zr(this._stopInputModalityDetector)).subscribe(i=>{this._setOrigin(i,!0)}))}_removeGlobalListeners(t){let e=t.rootNode;if(this._rootNodeFocusListenerCount.has(e)){let o=this._rootNodeFocusListenerCount.get(e);o>1?this._rootNodeFocusListenerCount.set(e,o-1):(e.removeEventListener(`focus`,this._rootNodeFocusAndBlurListener,Dt),e.removeEventListener(`blur`,this._rootNodeFocusAndBlurListener,Dt),this._rootNodeFocusListenerCount.delete(e))}--this._monitoredElementCount||(this._getWindow().removeEventListener(`focus`,this._windowFocusListener),this._stopInputModalityDetector.next(),clearTimeout(this._windowFocusTimeoutId),clearTimeout(this._originTimeoutId))}_originChanged(t,e,o){this._setClasses(t,e),this._emitOrigin(o,e),this._lastFocusOrigin=e}_getClosestElementsInfo(t){let e=[];return this._elementInfo.forEach((o,i)=>{(i===t||o.checkChildren&&i.contains(t))&&e.push([i,o])}),e}_isLastInteractionFromInputLabel(t){let{_mostRecentTarget:e,mostRecentModality:o}=this._inputModalityDetector;if(o!==`mouse`||!e||e===t||t.nodeName!==`INPUT`&&t.nodeName!==`TEXTAREA`||t.disabled)return!1;let i=t.labels;if(i){for(let s=0;s<i.length;s++)if(i[s].contains(e))return!0}return!1}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();function na(a){if(a.type===`characterData`&&a.target instanceof Comment)return!0;if(a.type===`childList`){for(let n=0;n<a.addedNodes.length;n++)if(!(a.addedNodes[n]instanceof Comment))return!1;for(let n=0;n<a.removedNodes.length;n++)if(!(a.removedNodes[n]instanceof Comment))return!1;return!0}return!1}var aa=(()=>{class a{create(t){return typeof MutationObserver>`u`?null:new MutationObserver(t)}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var oa=(()=>{class a{_mutationObserverFactory=p(aa);_observedElements=/* @__PURE__ */ new Map;_ngZone=p(K);ngOnDestroy(){this._observedElements.forEach((t,e)=>this._cleanupObserver(e))}observe(t){let e=hw(t);return new R(o=>{let s=this._observeElement(e).pipe(V(r=>r.filter(d=>!na(d))),me$1(r=>!!r.length)).subscribe(r=>{this._ngZone.run(()=>{o.next(r)})});return()=>{s.unsubscribe(),this._unobserveElement(e)}})}_observeElement(t){return this._ngZone.runOutsideAngular(()=>{if(this._observedElements.has(t))this._observedElements.get(t).count++;else{let e=new U,o=this._mutationObserverFactory.create(i=>e.next(i));o&&o.observe(t,{characterData:!0,childList:!0,subtree:!0}),this._observedElements.set(t,{observer:o,stream:e,count:1})}return this._observedElements.get(t).stream})}_unobserveElement(t){this._observedElements.has(t)&&(this._observedElements.get(t).count--,this._observedElements.get(t).count||this._cleanupObserver(t))}_cleanupObserver(t){if(this._observedElements.has(t)){let{observer:e,stream:o}=this._observedElements.get(t);e&&e.disconnect(),o.complete(),this._observedElements.delete(t)}}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var Qo=(()=>{class a{_contentObserver=p(oa);_elementRef=p(se$1);event=new te$1;get disabled(){return this._disabled}set disabled(t){this._disabled=t,this._disabled?this._unsubscribe():this._subscribe()}_disabled=!1;get debounce(){return this._debounce}set debounce(t){this._debounce=V0(t),this._subscribe()}_debounce;_currentSubscription=null;ngAfterContentInit(){!this._currentSubscription&&!this.disabled&&this._subscribe()}ngOnDestroy(){this._unsubscribe()}_subscribe(){this._unsubscribe();let t=this._contentObserver.observe(this._elementRef);this._currentSubscription=(this.debounce?t.pipe(_C(this.debounce)):t).subscribe(this.event)}_unsubscribe(){this._currentSubscription?.unsubscribe()}static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,selectors:[[``,`cdkObserveContent`,``]],inputs:{disabled:[2,`cdkObserveContentDisabled`,`disabled`,Oe],debounce:`debounce`},outputs:{event:`cdkObserveContent`},exportAs:[`cdkObserveContent`]})}return a})();var Nn=(()=>{class a{_platform=p(Lr);isDisabled(t){return t.hasAttribute(`disabled`)}isVisible(t){return ra(t)&&getComputedStyle(t).visibility===`visible`}isTabbable(t){if(!this._platform.isBrowser)return!1;let e=ia(pa(t));if(e&&(Sn(e)===-1||!this.isVisible(e)))return!1;let o=t.nodeName.toLowerCase(),i=Sn(t);return t.hasAttribute(`contenteditable`)?i!==-1:o===`iframe`||o===`object`||this._platform.WEBKIT&&this._platform.IOS&&!ua(t)?!1:o===`audio`?t.hasAttribute(`controls`)?i!==-1:!1:o===`video`?i===-1?!1:i!==null?!0:this._platform.FIREFOX||t.hasAttribute(`controls`):t.tabIndex>=0}isFocusable(t,e){return ba(t)&&!this.isDisabled(t)&&(e?.ignoreInert||!t.closest?.(`[inert]`))&&(e?.ignoreVisibility||this.isVisible(t))}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();function ia(a){try{return a.frameElement}catch{return null}}function ra(a){return!!(a.offsetWidth||a.offsetHeight||typeof a.getClientRects==`function`&&a.getClientRects().length)}function sa(a){let n=a.nodeName.toLowerCase();return n===`input`||n===`select`||n===`button`||n===`textarea`}function ca(a){return ma(a)&&a.type==`hidden`}function da(a){return la(a)&&a.hasAttribute(`href`)}function ma(a){return a.nodeName.toLowerCase()==`input`}function la(a){return a.nodeName.toLowerCase()==`a`}function wn(a){if(!a.hasAttribute(`tabindex`)||a.tabIndex===void 0)return!1;let n=a.getAttribute(`tabindex`);return!!(n&&!isNaN(parseInt(n,10)))}function Sn(a){if(!wn(a))return null;let n=parseInt(a.getAttribute(`tabindex`)||``,10);return isNaN(n)?-1:n}function ua(a){let n=a.nodeName.toLowerCase(),t=n===`input`&&a.type;return t===`text`||t===`password`||n===`select`||n===`textarea`}function ba(a){return ca(a)?!1:sa(a)||da(a)||a.hasAttribute(`contenteditable`)||wn(a)}function pa(a){return a.ownerDocument&&a.ownerDocument.defaultView||window}var Tt=class{_element;_checker;_ngZone;_document;_injector;_startAnchor=null;_endAnchor=null;_hasAttached=!1;startAnchorListener=()=>{!this.focusLastTabbableElement()&&this._checker.isFocusable(this._element)&&this._element.focus()};endAnchorListener=()=>{!this.focusFirstTabbableElement()&&this._checker.isFocusable(this._element)&&this._element.focus()};get enabled(){return this._enabled}set enabled(n){this._enabled=n,this._startAnchor&&this._endAnchor&&(this._toggleAnchorTabIndex(n,this._startAnchor),this._toggleAnchorTabIndex(n,this._endAnchor))}_enabled=!0;constructor(n,t,e,o,i=!1,s){this._element=n,this._checker=t,this._ngZone=e,this._document=o,this._injector=s,i||this.attachAnchors()}destroy(){let n=this._startAnchor,t=this._endAnchor;n&&(n.removeEventListener(`focus`,this.startAnchorListener),n.remove()),t&&(t.removeEventListener(`focus`,this.endAnchorListener),t.remove()),this._startAnchor=this._endAnchor=null,this._hasAttached=!1}attachAnchors(){return this._hasAttached?!0:(this._ngZone.runOutsideAngular(()=>{this._startAnchor||(this._startAnchor=this._createAnchor(),this._startAnchor.addEventListener(`focus`,this.startAnchorListener)),this._endAnchor||(this._endAnchor=this._createAnchor(),this._endAnchor.addEventListener(`focus`,this.endAnchorListener))}),this._element.parentNode&&(this._element.parentNode.insertBefore(this._startAnchor,this._element),this._element.parentNode.insertBefore(this._endAnchor,this._element.nextSibling),this._hasAttached=!0),this._hasAttached)}focusInitialElementWhenReady(n){return new Promise(t=>{this._executeOnStable(()=>t(this.focusInitialElement(n)))})}focusFirstTabbableElementWhenReady(n){return new Promise(t=>{this._executeOnStable(()=>t(this.focusFirstTabbableElement(n)))})}focusLastTabbableElementWhenReady(n){return new Promise(t=>{this._executeOnStable(()=>t(this.focusLastTabbableElement(n)))})}_getRegionBoundary(n){let t=this._element.querySelectorAll(`[cdk-focus-region-${n}], [cdkFocusRegion${n}], [cdk-focus-${n}]`);return n==`start`?t.length?t[0]:this._getFirstTabbableElement(this._element):t.length?t[t.length-1]:this._getLastTabbableElement(this._element)}focusInitialElement(n){let t=this._element.querySelector(`[cdk-focus-initial], [cdkFocusInitial]`);if(t){if(!this._checker.isFocusable(t)){let e=this._getFirstTabbableElement(t);return e?.focus(n),!!e}return t.focus(n),!0}return this.focusFirstTabbableElement(n)}focusFirstTabbableElement(n){let t=this._getRegionBoundary(`start`);return t&&t.focus(n),!!t}focusLastTabbableElement(n){let t=this._getRegionBoundary(`end`);return t&&t.focus(n),!!t}hasAttached(){return this._hasAttached}_getFirstTabbableElement(n){if(this._checker.isFocusable(n)&&this._checker.isTabbable(n))return n;let t=n.children;for(let e=0;e<t.length;e++){let o=t[e].nodeType===this._document.ELEMENT_NODE?this._getFirstTabbableElement(t[e]):null;if(o)return o}return null}_getLastTabbableElement(n){if(this._checker.isFocusable(n)&&this._checker.isTabbable(n))return n;let t=n.children;for(let e=t.length-1;e>=0;e--){let o=t[e].nodeType===this._document.ELEMENT_NODE?this._getLastTabbableElement(t[e]):null;if(o)return o}return null}_createAnchor(){let n=this._document.createElement(`div`);return this._toggleAnchorTabIndex(this._enabled,n),n.classList.add(`cdk-visually-hidden`),n.classList.add(`cdk-focus-trap-anchor`),n.setAttribute(`aria-hidden`,`true`),n}_toggleAnchorTabIndex(n,t){n?t.setAttribute(`tabindex`,`0`):t.removeAttribute(`tabindex`)}toggleAnchors(n){this._startAnchor&&this._endAnchor&&(this._toggleAnchorTabIndex(n,this._startAnchor),this._toggleAnchorTabIndex(n,this._endAnchor))}_executeOnStable(n){Cr(n,{injector:this._injector})}};var fa=(()=>{class a{_checker=p(Nn);_ngZone=p(K);_document=p(j);_injector=p(Y);constructor(){p(Bl).load(Y5)}create(t,e=!1){return new Tt(t,this._checker,this._ngZone,this._document,e,this._injector)}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var kn=new E$1(`liveAnnouncerElement`,{providedIn:`root`,factory:()=>null});var En=new E$1(`LIVE_ANNOUNCER_DEFAULT_OPTIONS`);var ha=0;var se=(()=>{class a{_ngZone=p(K);_defaultOptions=p(En,{optional:!0});_liveElement;_document=p(j);_sanitizer=p(fp);_previousTimeout;_currentPromise;_currentResolve;constructor(){let t=p(kn,{optional:!0});this._liveElement=t||this._createLiveElement()}announce(t,...e){let o=this._defaultOptions,i,s;return e.length===1&&typeof e[0]==`number`?s=e[0]:[i,s]=e,this.clear(),clearTimeout(this._previousTimeout),i||(i=o&&o.politeness?o.politeness:`polite`),s==null&&o&&(s=o.duration),this._liveElement.setAttribute(`aria-live`,i),this._liveElement.id&&this._exposeAnnouncerToModals(this._liveElement.id),this._ngZone.runOutsideAngular(()=>(this._currentPromise||(this._currentPromise=new Promise(r=>this._currentResolve=r)),clearTimeout(this._previousTimeout),this._previousTimeout=setTimeout(()=>{!t||typeof t==`string`?this._liveElement.textContent=t:Z5(this._liveElement,t,this._sanitizer),typeof s==`number`&&(this._previousTimeout=setTimeout(()=>this.clear(),s)),this._currentResolve?.(),this._currentPromise=this._currentResolve=void 0},100),this._currentPromise))}clear(){this._liveElement&&(this._liveElement.textContent=``)}ngOnDestroy(){clearTimeout(this._previousTimeout),this._liveElement?.remove(),this._liveElement=null,this._currentResolve?.(),this._currentPromise=this._currentResolve=void 0}_createLiveElement(){let t=`cdk-live-announcer-element`,e=this._document.getElementsByClassName(t),o=this._document.createElement(`div`);for(let i=0;i<e.length;i++)e[i].remove();return o.classList.add(t),o.classList.add(`cdk-visually-hidden`),o.setAttribute(`aria-atomic`,`true`),o.setAttribute(`aria-live`,`polite`),o.id=`cdk-live-announcer-${ha++}`,this._document.body.appendChild(o),o}_exposeAnnouncerToModals(t){let e=this._document.querySelectorAll(`body > .cdk-overlay-container [aria-modal="true"]`);for(let o=0;o<e.length;o++){let i=e[o],s=i.getAttribute(`aria-owns`);s?s.indexOf(t)===-1&&i.setAttribute(`aria-owns`,s+` `+t):i.setAttribute(`aria-owns`,t)}}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var va=200;var Rt=class{_letterKeyStream=new U;_items=[];_selectedItemIndex=-1;_pressedLetters=[];_skipPredicateFn;_selectedItem=new U;selectedItem=this._selectedItem;constructor(n,t){let e=typeof t?.debounceInterval==`number`?t.debounceInterval:va;t?.skipPredicate&&(this._skipPredicateFn=t.skipPredicate),this.setItems(n),this._setupKeyHandler(e)}destroy(){this._pressedLetters=[],this._letterKeyStream.complete(),this._selectedItem.complete()}setCurrentSelectedItemIndex(n){this._selectedItemIndex=n}setItems(n){this._items=n}handleKey(n){let t=n.keyCode;n.key&&n.key.length===1?this._letterKeyStream.next(n.key.toLocaleUpperCase()):(t>=65&&t<=90||t>=48&&t<=57)&&this._letterKeyStream.next(String.fromCharCode(t))}isTyping(){return this._pressedLetters.length>0}reset(){this._pressedLetters=[]}_setupKeyHandler(n){this._letterKeyStream.pipe(Me(t=>this._pressedLetters.push(t)),_C(n),me$1(()=>this._pressedLetters.length>0),V(()=>this._pressedLetters.join(``).toLocaleUpperCase())).subscribe(t=>{for(let e=1;e<this._items.length+1;e++){let o=(this._selectedItemIndex+e)%this._items.length,i=this._items[o];if(!this._skipPredicateFn?.(i)&&i.getLabel?.().toLocaleUpperCase().trim().indexOf(t)===0){this._selectedItem.next(i);break}}this._pressedLetters=[]})}};var Pt=class{_items;_activeItemIndex=$$1(-1);_activeItem=$$1(null);_wrap=!1;_typeaheadSubscription=z$1.EMPTY;_itemChangesSubscription;_vertical=!0;_horizontal=null;_allowedModifierKeys=[];_homeAndEnd=!1;_pageUpAndDown={enabled:!1,delta:10};_effectRef;_typeahead;_skipPredicateFn=n=>n.disabled;constructor(n,t){this._items=n,n instanceof rc?this._itemChangesSubscription=n.changes.subscribe(e=>this._itemsChanged(e.toArray())):pr(n)&&(this._effectRef=Oi(()=>this._itemsChanged(n()),{injector:t}))}tabOut=new U;change=new U;skipPredicate(n){return this._skipPredicateFn=n,this}withWrap(n=!0){return this._wrap=n,this}withVerticalOrientation(n=!0){return this._vertical=n,this}withHorizontalOrientation(n){return this._horizontal=n,this}withAllowedModifierKeys(n){return this._allowedModifierKeys=n,this}withTypeAhead(n=200){this._typeaheadSubscription.unsubscribe();let t=this._getItemsArray();return this._typeahead=new Rt(t,{debounceInterval:typeof n==`number`?n:void 0,skipPredicate:e=>this._skipPredicateFn(e)}),this._typeaheadSubscription=this._typeahead.selectedItem.subscribe(e=>{this.setActiveItem(e)}),this}cancelTypeahead(){return this._typeahead?.reset(),this}withHomeAndEnd(n=!0){return this._homeAndEnd=n,this}withPageUpDown(n=!0,t=10){return this._pageUpAndDown={enabled:n,delta:t},this}setActiveItem(n){let t=this._activeItem();this.updateActiveItem(n),this._activeItem()!==t&&this.change.next(this._activeItemIndex())}onKeydown(n){let t=n.keyCode,o=[`altKey`,`ctrlKey`,`metaKey`,`shiftKey`].every(i=>!n[i]||this._allowedModifierKeys.indexOf(i)>-1);switch(t){case 9:this.tabOut.next();return;case 40:if(this._vertical&&o){this.setNextItemActive();break}else return;case 38:if(this._vertical&&o){this.setPreviousItemActive();break}else return;case 39:if(this._horizontal&&o){this._horizontal===`rtl`?this.setPreviousItemActive():this.setNextItemActive();break}else return;case 37:if(this._horizontal&&o){this._horizontal===`rtl`?this.setNextItemActive():this.setPreviousItemActive();break}else return;case 36:if(this._homeAndEnd&&o){this.setFirstItemActive();break}else return;case 35:if(this._homeAndEnd&&o){this.setLastItemActive();break}else return;case 33:if(this._pageUpAndDown.enabled&&o){let i=this._activeItemIndex()-this._pageUpAndDown.delta;this._setActiveItemByIndex(i>0?i:0,1);break}else return;case 34:if(this._pageUpAndDown.enabled&&o){let i=this._activeItemIndex()+this._pageUpAndDown.delta,s=this._getItemsArray().length;this._setActiveItemByIndex(i<s?i:s-1,-1);break}else return;default:(o||yw(n,`shiftKey`))&&this._typeahead?.handleKey(n);return}this._typeahead?.reset(),n.preventDefault()}get activeItemIndex(){return this._activeItemIndex()}get activeItem(){return this._activeItem()}isTyping(){return!!this._typeahead&&this._typeahead.isTyping()}setFirstItemActive(){this._setActiveItemByIndex(0,1)}setLastItemActive(){this._setActiveItemByIndex(this._getItemsArray().length-1,-1)}setNextItemActive(){this._activeItemIndex()<0?this.setFirstItemActive():this._setActiveItemByDelta(1)}setPreviousItemActive(){this._activeItemIndex()<0&&this._wrap?this.setLastItemActive():this._setActiveItemByDelta(-1)}updateActiveItem(n){let t=this._getItemsArray(),e=typeof n==`number`?n:t.indexOf(n),o=t[e];this._activeItem.set(o??null),this._activeItemIndex.set(e),this._typeahead?.setCurrentSelectedItemIndex(e)}destroy(){this._typeaheadSubscription.unsubscribe(),this._itemChangesSubscription?.unsubscribe(),this._effectRef?.destroy(),this._typeahead?.destroy(),this.tabOut.complete(),this.change.complete()}_setActiveItemByDelta(n){this._wrap?this._setActiveInWrapMode(n):this._setActiveInDefaultMode(n)}_setActiveInWrapMode(n){let t=this._getItemsArray();for(let e=1;e<=t.length;e++){let o=(this._activeItemIndex()+n*e+t.length)%t.length,i=t[o];if(!this._skipPredicateFn(i)){this.setActiveItem(o);return}}}_setActiveInDefaultMode(n){this._setActiveItemByIndex(this._activeItemIndex()+n,n)}_setActiveItemByIndex(n,t){let e=this._getItemsArray();if(e[n]){for(;this._skipPredicateFn(e[n]);)if(n+=t,!e[n])return;this.setActiveItem(n)}}_getItemsArray(){return pr(this._items)?this._items():this._items instanceof rc?this._items.toArray():this._items}_itemsChanged(n){this._typeahead?.setItems(n);let t=this._activeItem();if(t){let e=n.indexOf(t);e>-1&&e!==this._activeItemIndex()&&(this._activeItemIndex.set(e),this._typeahead?.setCurrentSelectedItemIndex(e))}}};var ce=class extends Pt{_origin=`program`;setFocusOrigin(n){return this._origin=n,this}setActiveItem(n){super.setActiveItem(n),this.activeItem&&this.activeItem.focus(this._origin)}};function Wi(a){return a!=null&&`${a}`!=`false`}var et;var An=[`color`,`button`,`checkbox`,`date`,`datetime-local`,`email`,`file`,`hidden`,`image`,`month`,`number`,`password`,`radio`,`range`,`reset`,`search`,`submit`,`tel`,`text`,`time`,`url`,`week`];function Ji(){if(et)return et;if(typeof document!=`object`||!document)return et=new Set(An),et;let a=document.createElement(`input`);return et=new Set(An.filter(n=>(a.setAttribute(`type`,n),a.type===n))),et}var ga=new E$1(`MATERIAL_ANIMATIONS`);var In=null;function ya(){return p(ga,{optional:!0})?.animationsDisabled||p(Sd,{optional:!0})===`NoopAnimations`?`di-disabled`:(In??=p(It).matchMedia(`(prefers-reduced-motion)`).matches,In?`reduced-motion`:`enabled`)}function z(){return ya()!==`enabled`}var E=(function(a){return a[a.FADING_IN=0]=`FADING_IN`,a[a.VISIBLE=1]=`VISIBLE`,a[a.FADING_OUT=2]=`FADING_OUT`,a[a.HIDDEN=3]=`HIDDEN`,a})(E||{});var de=class{_renderer;element;config;_animationForciblyDisabledThroughCss;state=E.HIDDEN;constructor(n,t,e,o=!1){this._renderer=n,this.element=t,this.config=e,this._animationForciblyDisabledThroughCss=o}fadeOut(){this._renderer.fadeOutRipple(this)}};var Mn=tt({passive:!0,capture:!0});var me=class{_events=/* @__PURE__ */ new Map;addHandler(n,t,e,o){let i=this._events.get(t);if(i){let s=i.get(e);s?s.add(o):i.set(e,/* @__PURE__ */ new Set([o]))}else this._events.set(t,/* @__PURE__ */ new Map([[e,/* @__PURE__ */ new Set([o])]])),n.runOutsideAngular(()=>{document.addEventListener(t,this._delegateEventHandler,Mn)})}removeHandler(n,t,e){let o=this._events.get(n);if(!o)return;let i=o.get(t);i&&(i.delete(e),i.size===0&&o.delete(t),o.size===0&&(this._events.delete(n),document.removeEventListener(n,this._delegateEventHandler,Mn)))}_delegateEventHandler=n=>{let t=Fl(n);t&&this._events.get(n.type)?.forEach((e,o)=>{(o===t||o.contains(t))&&e.forEach(i=>i.handleEvent(n))})}};var pt={enterDuration:225,exitDuration:150};var _a=800;var Cn=tt({passive:!0,capture:!0});var Dn=[`mousedown`,`touchstart`];var Tn=[`mouseup`,`mouseleave`,`touchend`,`touchcancel`];var xa=(()=>{class a{static ɵfac=function(e){return new(e||a)};static ɵcmp=Bt({type:a,selectors:[[`ng-component`]],hostAttrs:[`mat-ripple-style-loader`,``],decls:0,vars:0,template:function(e,o){},styles:[`.mat-ripple {
  overflow: hidden;
  position: relative;
}
.mat-ripple:not(:empty) {
  transform: translateZ(0);
}

.mat-ripple.mat-ripple-unbounded {
  overflow: visible;
}

.mat-ripple-element {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  transition: opacity, transform 0ms cubic-bezier(0, 0, 0.2, 1);
  transform: scale3d(0, 0, 0);
  background-color: var(--%NS%mat-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 10%, transparent));
}
@media (forced-colors: active) {
  .mat-ripple-element {
    display: none;
  }
}
.cdk-drag-preview .mat-ripple-element, .cdk-drag-placeholder .mat-ripple-element {
  display: none;
}
`],encapsulation:2})}return a})();var ft=class a{_target;_ngZone;_platform;_containerElement;_triggerElement=null;_isPointerDown=!1;_activeRipples=/* @__PURE__ */ new Map;_mostRecentTransientRipple=null;_lastTouchStartEvent;_pointerUpEventsRegistered=!1;_containerRect=null;static _eventManager=new me;constructor(n,t,e,o,i){this._target=n,this._ngZone=t,this._platform=o,o.isBrowser&&(this._containerElement=hw(e)),i&&i.get(Bl).load(xa)}fadeInRipple(n,t,e={}){let o=this._containerRect=this._containerRect||this._containerElement.getBoundingClientRect(),i=l$1(l$1({},pt),e.animation);e.centered&&(n=o.left+o.width/2,t=o.top+o.height/2);let s=e.radius||Sa(n,t,o),r=n-o.left,d=t-o.top,b=i.enterDuration,u=document.createElement(`div`);u.classList.add(`mat-ripple-element`),u.style.left=`${r-s}px`,u.style.top=`${d-s}px`,u.style.height=`${s*2}px`,u.style.width=`${s*2}px`,e.color!=null&&(u.style.backgroundColor=e.color),u.style.transitionDuration=`${b}ms`,this._containerElement.appendChild(u);let H=window.getComputedStyle(u),Un=H.transitionProperty,ve=H.transitionDuration,Ft=Un===`none`||ve===`0s`||ve===`0s, 0s`||o.width===0&&o.height===0,V=new de(this,u,e,Ft);u.style.transform=`scale3d(1, 1, 1)`,V.state=E.FADING_IN,e.persistent||(this._mostRecentTransientRipple=V);let vt=null;return!Ft&&(b||i.exitDuration)&&this._ngZone.runOutsideAngular(()=>{let ge=()=>{vt&&(vt.fallbackTimer=null),clearTimeout(ye),this._finishRippleTransition(V)},Bt=()=>this._destroyRipple(V),ye=setTimeout(Bt,b+100);u.addEventListener(`transitionend`,ge),u.addEventListener(`transitioncancel`,Bt),vt={onTransitionEnd:ge,onTransitionCancel:Bt,fallbackTimer:ye}}),this._activeRipples.set(V,vt),(Ft||!b)&&this._finishRippleTransition(V),V}fadeOutRipple(n){if(n.state===E.FADING_OUT||n.state===E.HIDDEN)return;let t=n.element,e=l$1(l$1({},pt),n.config.animation);t.style.transitionDuration=`${e.exitDuration}ms`,t.style.opacity=`0`,n.state=E.FADING_OUT,(n._animationForciblyDisabledThroughCss||!e.exitDuration)&&this._finishRippleTransition(n)}fadeOutAll(){this._getActiveRipples().forEach(n=>n.fadeOut())}fadeOutAllNonPersistent(){this._getActiveRipples().forEach(n=>{n.config.persistent||n.fadeOut()})}setupTriggerEvents(n){let t=hw(n);!this._platform.isBrowser||!t||t===this._triggerElement||(this._removeTriggerEvents(),this._triggerElement=t,Dn.forEach(e=>{a._eventManager.addHandler(this._ngZone,e,t,this)}))}handleEvent(n){n.type===`mousedown`?this._onMousedown(n):n.type===`touchstart`?this._onTouchStart(n):this._onPointerUp(),this._pointerUpEventsRegistered||(this._ngZone.runOutsideAngular(()=>{Tn.forEach(t=>{this._triggerElement.addEventListener(t,this,Cn)})}),this._pointerUpEventsRegistered=!0)}_finishRippleTransition(n){n.state===E.FADING_IN?this._startFadeOutTransition(n):n.state===E.FADING_OUT&&this._destroyRipple(n)}_startFadeOutTransition(n){let t=n===this._mostRecentTransientRipple,{persistent:e}=n.config;n.state=E.VISIBLE,!e&&(!t||!this._isPointerDown)&&n.fadeOut()}_destroyRipple(n){let t=this._activeRipples.get(n)??null;this._activeRipples.delete(n),this._activeRipples.size||(this._containerRect=null),n===this._mostRecentTransientRipple&&(this._mostRecentTransientRipple=null),n.state=E.HIDDEN,t!==null&&(n.element.removeEventListener(`transitionend`,t.onTransitionEnd),n.element.removeEventListener(`transitioncancel`,t.onTransitionCancel),t.fallbackTimer!==null&&clearTimeout(t.fallbackTimer)),n.element.remove()}_onMousedown(n){let t=mt(n),e=this._lastTouchStartEvent&&Date.now()<this._lastTouchStartEvent+_a;!this._target.rippleDisabled&&!t&&!e&&(this._isPointerDown=!0,this.fadeInRipple(n.clientX,n.clientY,this._target.rippleConfig))}_onTouchStart(n){if(!this._target.rippleDisabled&&!lt(n)){this._lastTouchStartEvent=Date.now(),this._isPointerDown=!0;let t=n.changedTouches;if(t)for(let e=0;e<t.length;e++)this.fadeInRipple(t[e].clientX,t[e].clientY,this._target.rippleConfig)}}_onPointerUp(){this._isPointerDown&&(this._isPointerDown=!1,this._getActiveRipples().forEach(n=>{let t=n.state===E.VISIBLE||n.config.terminateOnPointerUp&&n.state===E.FADING_IN;!n.config.persistent&&t&&n.fadeOut()}))}_getActiveRipples(){return Array.from(this._activeRipples.keys())}_removeTriggerEvents(){let n=this._triggerElement;n&&(Dn.forEach(t=>a._eventManager.removeHandler(t,n,this)),this._pointerUpEventsRegistered&&(Tn.forEach(t=>n.removeEventListener(t,this,Cn)),this._pointerUpEventsRegistered=!1))}};function Sa(a,n,t){let e=Math.max(Math.abs(a-t.left),Math.abs(a-t.right)),o=Math.max(Math.abs(n-t.top),Math.abs(n-t.bottom));return Math.sqrt(e*e+o*o)}var le=new E$1(`mat-ripple-global-options`);var vr=(()=>{class a{_elementRef=p(se$1);_animationsDisabled=z();color;unbounded=!1;centered=!1;radius=0;animation;get disabled(){return this._disabled}set disabled(t){t&&this.fadeOutAllNonPersistent(),this._disabled=t,this._setupTriggerEventsIfEnabled()}_disabled=!1;get trigger(){return this._trigger||this._elementRef.nativeElement}set trigger(t){this._trigger=t,this._setupTriggerEventsIfEnabled()}_trigger;_rippleRenderer;_globalOptions;_isInitialized=!1;constructor(){let t=p(K),e=p(Lr),o=p(le,{optional:!0}),i=p(Y);this._globalOptions=o||{},this._rippleRenderer=new ft(this,t,this._elementRef,e,i)}ngOnInit(){this._isInitialized=!0,this._setupTriggerEventsIfEnabled()}ngOnDestroy(){this._rippleRenderer._removeTriggerEvents()}fadeOutAll(){this._rippleRenderer.fadeOutAll()}fadeOutAllNonPersistent(){this._rippleRenderer.fadeOutAllNonPersistent()}get rippleConfig(){return{centered:this.centered,radius:this.radius,color:this.color,animation:l$1(l$1(l$1({},this._globalOptions.animation),this._animationsDisabled?{enterDuration:0,exitDuration:0}:{}),this.animation),terminateOnPointerUp:this._globalOptions.terminateOnPointerUp}}get rippleDisabled(){return this.disabled||!!this._globalOptions.disabled}_setupTriggerEventsIfEnabled(){!this.disabled&&this._isInitialized&&this._rippleRenderer.setupTriggerEvents(this.trigger)}launch(t,e=0,o){return typeof t==`number`?this._rippleRenderer.fadeInRipple(t,e,l$1(l$1({},this.rippleConfig),o)):this._rippleRenderer.fadeInRipple(0,0,l$1(l$1({},this.rippleConfig),t))}static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,selectors:[[``,`mat-ripple`,``],[``,`matRipple`,``]],hostAttrs:[1,`mat-ripple`],hostVars:2,hostBindings:function(e,o){e&2&&Ki(`mat-ripple-unbounded`,o.unbounded)},inputs:{color:[0,`matRippleColor`,`color`],unbounded:[0,`matRippleUnbounded`,`unbounded`],centered:[0,`matRippleCentered`,`centered`],radius:[0,`matRippleRadius`,`radius`],animation:[0,`matRippleAnimation`,`animation`],disabled:[0,`matRippleDisabled`,`disabled`],trigger:[0,`matRippleTrigger`,`trigger`]},exportAs:[`matRipple`]})}return a})();var Na={capture:!0};var wa=[`focus`,`mousedown`,`mouseenter`,`touchstart`];var ue=`mat-ripple-loader-uninitialized`;var be=`mat-ripple-loader-class-name`;var Rn=`mat-ripple-loader-centered`;var Ot=`mat-ripple-loader-disabled`;var Pn=(()=>{class a{_document=p(j);_animationsDisabled=z();_globalRippleOptions=p(le,{optional:!0});_platform=p(Lr);_ngZone=p(K);_injector=p(Y);_eventCleanups;_hosts=/* @__PURE__ */ new Map;constructor(){let t=p(He).createRenderer(null,null);this._eventCleanups=this._ngZone.runOutsideAngular(()=>wa.map(e=>t.listen(this._document,e,this._onInteraction,Na)))}ngOnDestroy(){let t=this._hosts.keys();for(let e of t)this.destroyRipple(e);this._eventCleanups.forEach(e=>e())}configureRipple(t,e){t.setAttribute(ue,this._globalRippleOptions?.namespace??``),(e.className||!t.hasAttribute(be))&&t.setAttribute(be,e.className||``),e.centered&&t.setAttribute(Rn,``),e.disabled&&t.setAttribute(Ot,``)}setDisabled(t,e){let o=this._hosts.get(t);if(o){let i=e||this._isGloballyDisabled();o.target.rippleDisabled=i,!i&&!o.hasSetUpEvents&&(o.hasSetUpEvents=!0,o.renderer.setupTriggerEvents(t))}else e?t.setAttribute(Ot,``):t.removeAttribute(Ot)}_onInteraction=t=>{let e=Fl(t);if(e instanceof HTMLElement){let o=e.closest(`[${ue}="${this._globalRippleOptions?.namespace??``}"]`);o&&this._createRipple(o)}};_createRipple(t){if(!this._document||this._hosts.has(t))return;t.querySelector(`.mat-ripple`)?.remove();let e=this._document.createElement(`span`);e.classList.add(`mat-ripple`,t.getAttribute(be)),t.append(e);let o=this._globalRippleOptions,i=this._animationsDisabled?0:o?.animation?.enterDuration??pt.enterDuration,s=this._animationsDisabled?0:o?.animation?.exitDuration??pt.exitDuration,r={rippleDisabled:this._isGloballyDisabled()||t.hasAttribute(Ot),rippleConfig:{centered:t.hasAttribute(Rn),terminateOnPointerUp:o?.terminateOnPointerUp,animation:{enterDuration:i,exitDuration:s}}},d=new ft(r,this._ngZone,e,this._platform,this._injector),b=!r.rippleDisabled;b&&d.setupTriggerEvents(t),this._hosts.set(t,{target:r,renderer:d,hasSetUpEvents:b}),t.removeAttribute(ue)}_isGloballyDisabled(){return this._animationsDisabled||!!this._globalRippleOptions?.disabled}destroyRipple(t){let e=this._hosts.get(t);e&&(e.renderer._removeTriggerEvents(),this._hosts.delete(t))}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var On=(()=>{class a{static ɵfac=function(e){return new(e||a)};static ɵcmp=Bt({type:a,selectors:[[`structural-styles`]],decls:0,vars:0,template:function(e,o){},styles:[`.mat-focus-indicator {
  position: relative;
}
.mat-focus-indicator::before {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  box-sizing: border-box;
  pointer-events: none;
  display: var(--%NS%mat-focus-indicator-display, none);
  border-width: var(--%NS%mat-focus-indicator-border-width, 3px);
  border-style: var(--%NS%mat-focus-indicator-border-style, solid);
  border-color: var(--%NS%mat-focus-indicator-border-color, transparent);
  border-radius: var(--%NS%mat-focus-indicator-border-radius, 4px);
}
.mat-focus-indicator:focus-visible::before {
  content: "";
}

@media (forced-colors: active) {
  html {
    --%NS%mat-focus-indicator-display: block;
    --%NS%mat-focus-indicator-fallback-border-style: none;
  }
}
`],encapsulation:2})}return a})();var ka=new E$1(`MAT_BUTTON_CONFIG`);function Fn(a){return a==null?void 0:KR(a)}var pe=(()=>{class a{_elementRef=p(se$1);_ngZone=p(K);_animationsDisabled=z();_config=p(ka,{optional:!0});_focusMonitor=p(oe);_cleanupClick;_renderer=p(lt$1);_rippleLoader=p(Pn);_isAnchor;_isFab=!1;color;get disableRipple(){return this._disableRipple}set disableRipple(t){this._disableRipple=t,this._updateRippleDisabled()}_disableRipple=!1;get disabled(){return this._disabled}set disabled(t){this._disabled=t,this._updateRippleDisabled()}_disabled=!1;ariaDisabled;disabledInteractive;tabIndex;set _tabindex(t){this.tabIndex=t}showProgress=ns(!1,{transform:Oe});constructor(){p(Bl).load(On);let t=this._elementRef.nativeElement;this._isAnchor=t.tagName===`A`,this.disabledInteractive=this._config?.disabledInteractive??!1,this.color=this._config?.color??null,this._rippleLoader?.configureRipple(t,{className:`mat-mdc-button-ripple`})}ngAfterViewInit(){this._focusMonitor.monitor(this._elementRef,!0),this._isAnchor&&this._setupAsAnchor()}ngOnDestroy(){this._cleanupClick?.(),this._focusMonitor.stopMonitoring(this._elementRef),this._rippleLoader?.destroyRipple(this._elementRef.nativeElement)}focus(t=`program`,e){t?this._focusMonitor.focusVia(this._elementRef.nativeElement,t,e):this._elementRef.nativeElement.focus(e)}_getAriaDisabled(){return this.ariaDisabled!=null?this.ariaDisabled:this._isAnchor?this.disabled||null:this.disabled&&this.disabledInteractive?!0:null}_getDisabledAttribute(){return this.disabledInteractive||!this.disabled?null:!0}_updateRippleDisabled(){this._rippleLoader?.setDisabled(this._elementRef.nativeElement,this.disableRipple||this.disabled)}_getTabIndex(){return this._isAnchor?this.disabled&&!this.disabledInteractive?-1:this.tabIndex:this.tabIndex}_setupAsAnchor(){this._cleanupClick=this._ngZone.runOutsideAngular(()=>this._renderer.listen(this._elementRef.nativeElement,`click`,t=>{this.disabled&&(t.preventDefault(),t.stopImmediatePropagation())}))}static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,hostAttrs:[1,`mat-mdc-button-base`],hostVars:15,hostBindings:function(e,o){e&2&&(Sr(`disabled`,o._getDisabledAttribute())(`aria-disabled`,o._getAriaDisabled())(`tabindex`,o._getTabIndex()),Nh(o.color?`mat-`+o.color:``),Ki(`mat-mdc-button-progress-indicator-shown`,o.showProgress())(`mat-mdc-button-disabled`,o.disabled)(`mat-mdc-button-disabled-interactive`,o.disabledInteractive)(`mat-unthemed`,!o.color)(`_mat-animation-noopable`,o._animationsDisabled))},inputs:{color:`color`,disableRipple:[2,`disableRipple`,`disableRipple`,Oe],disabled:[2,`disabled`,`disabled`,Oe],ariaDisabled:[2,`aria-disabled`,`ariaDisabled`,Oe],disabledInteractive:[2,`disabledInteractive`,`disabledInteractive`,Oe],tabIndex:[2,`tabIndex`,`tabIndex`,Fn],_tabindex:[2,`tabindex`,`_tabindex`,Fn],showProgress:[1,`showProgress`]}})}return a})();var Ea=(()=>{class a extends pe{constructor(){super(),this._rippleLoader.configureRipple(this._elementRef.nativeElement,{centered:!0})}static ɵfac=function(e){return new(e||a)};static ɵcmp=(function(){let t=[`*`,[[``,`progressIndicator`,``]]],e=[`*`,`[progressIndicator]`];function o(i,s){i&1&&(Ac(0,`div`,1),Pc(1,1),xc())}return Bt({type:a,selectors:[[`button`,`mat-icon-button`,``],[`a`,`mat-icon-button`,``],[`button`,`matIconButton`,``],[`a`,`matIconButton`,``]],hostAttrs:[1,`mdc-icon-button`,`mat-mdc-icon-button`],exportAs:[`matButton`,`matAnchor`],features:[Zi],ngContentSelectors:e,decls:5,vars:1,consts:[[1,`mat-mdc-button-persistent-ripple`,`mdc-icon-button__ripple`],[1,`mat-mdc-button-progress-indicator-container`],[1,`mat-focus-indicator`],[1,`mat-mdc-button-touch-target`]],template:function(s,r){s&1&&(kc(t),Ih(0,`span`,0),Pc(1),vM(2,o,2,0,`div`,1),Ih(3,`span`,2)(4,`span`,3)),s&2&&(Wv(2),EM(r.showProgress()?2:-1))},styles:[`.mat-mdc-icon-button {
  -webkit-user-select: none;
  user-select: none;
  display: inline-block;
  position: relative;
  box-sizing: border-box;
  border: none;
  outline: none;
  background-color: transparent;
  fill: currentColor;
  text-decoration: none;
  cursor: pointer;
  z-index: 0;
  overflow: visible;
  border-radius: var(--%NS%mat-icon-button-container-shape, var(--%NS%mat-sys-corner-full, 50%));
  flex-shrink: 0;
  text-align: center;
  width: var(--%NS%mat-icon-button-state-layer-size, 40px);
  height: var(--%NS%mat-icon-button-state-layer-size, 40px);
  padding: calc(calc(var(--%NS%mat-icon-button-state-layer-size, 40px) - var(--%NS%mat-icon-button-icon-size, 24px)) / 2);
  font-size: var(--%NS%mat-icon-button-icon-size, 24px);
  color: var(--%NS%mat-icon-button-icon-color, var(--%NS%mat-sys-on-surface-variant));
  -webkit-tap-highlight-color: transparent;
}
.mat-mdc-icon-button .mat-mdc-button-ripple,
.mat-mdc-icon-button .mat-mdc-button-persistent-ripple,
.mat-mdc-icon-button .mat-mdc-button-persistent-ripple::before {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  pointer-events: none;
  border-radius: inherit;
}
.mat-mdc-icon-button .mat-mdc-button-ripple {
  overflow: hidden;
}
.mat-mdc-icon-button .mat-mdc-button-persistent-ripple::before {
  content: "";
  opacity: 0;
}
.mat-mdc-icon-button .mdc-button__label,
.mat-mdc-icon-button .mat-icon {
  z-index: 1;
  position: relative;
}
.mat-mdc-icon-button .mat-focus-indicator {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  border-radius: inherit;
}
.mat-mdc-icon-button:focus-visible > .mat-focus-indicator::before {
  content: "";
  border-radius: inherit;
}
.mat-mdc-icon-button .mat-ripple-element {
  background-color: var(--%NS%mat-icon-button-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface-variant) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-mdc-icon-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-icon-button-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-icon-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-icon-button-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-icon-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-icon-button-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-mdc-icon-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-icon-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-icon-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-icon-button-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-mdc-icon-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-icon-button-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-mdc-icon-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-icon-button-touch-target-size, 48px);
  display: var(--%NS%mat-icon-button-touch-target-display, block);
  left: 50%;
  width: var(--%NS%mat-icon-button-touch-target-size, 48px);
  transform: translate(-50%, -50%);
}
.mat-mdc-icon-button._mat-animation-noopable {
  transition: none !important;
  animation: none !important;
}
.mat-mdc-icon-button[disabled], .mat-mdc-icon-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-icon-button-disabled-icon-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
}
.mat-mdc-icon-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}
.mat-mdc-icon-button img,
.mat-mdc-icon-button svg {
  width: var(--%NS%mat-icon-button-icon-size, 24px);
  height: var(--%NS%mat-icon-button-icon-size, 24px);
  vertical-align: baseline;
}
.mat-mdc-icon-button .mat-mdc-button-progress-indicator-container .mdc-circular-progress__determinate-circle-graphic {
  width: inherit;
  height: inherit;
}
.mat-mdc-icon-button .mat-mdc-button-progress-indicator-container .mdc-circular-progress__indeterminate-circle-graphic {
  height: 100%;
}
.mat-mdc-icon-button .mat-mdc-button-persistent-ripple {
  border-radius: var(--%NS%mat-icon-button-container-shape, var(--%NS%mat-sys-corner-full, 50%));
}
.mat-mdc-icon-button[hidden] {
  display: none;
}
.mat-mdc-icon-button.mat-unthemed:not(.mdc-ripple-upgraded):focus::before, .mat-mdc-icon-button.mat-primary:not(.mdc-ripple-upgraded):focus::before, .mat-mdc-icon-button.mat-accent:not(.mdc-ripple-upgraded):focus::before, .mat-mdc-icon-button.mat-warn:not(.mdc-ripple-upgraded):focus::before {
  background: transparent;
  opacity: 1;
}

.mat-mdc-button-progress-indicator-container {
  position: absolute;
  inset-inline-start: 0;
  inset-block-start: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
}

.mat-mdc-button-progress-indicator-shown mat-icon {
  visibility: hidden;
}
`,`@media (forced-colors: active) {
  .mat-mdc-button:not(.mdc-button--outlined),
  .mat-mdc-unelevated-button:not(.mdc-button--outlined),
  .mat-mdc-raised-button:not(.mdc-button--outlined),
  .mat-mdc-outlined-button:not(.mdc-button--outlined),
  .mat-mdc-button-base.mat-tonal-button,
  .mat-mdc-icon-button.mat-mdc-icon-button,
  .mat-mdc-outlined-button .mdc-button__ripple {
    outline: solid 1px;
  }
}
`],encapsulation:2})})()}return a})();var Bn=/* @__PURE__ */ new Map([[`text`,[`mat-mdc-button`]],[`filled`,[`mdc-button--unelevated`,`mat-mdc-unelevated-button`]],[`elevated`,[`mdc-button--raised`,`mat-mdc-raised-button`]],[`outlined`,[`mdc-button--outlined`,`mat-mdc-outlined-button`]],[`tonal`,[`mat-tonal-button`]]]);var zn=(()=>{class a extends pe{get appearance(){return this._appearance}set appearance(t){this.setAppearance(t||this._config?.defaultAppearance||`text`)}_appearance=null;constructor(){super();let t=Aa(this._elementRef.nativeElement);t&&this.setAppearance(t)}setAppearance(t){if(t===this._appearance)return;let e=this._elementRef.nativeElement.classList,o=this._appearance?Bn.get(this._appearance):null,i=Bn.get(t);o&&e.remove(...o),e.add(...i),this._appearance=t}static ɵfac=function(e){return new(e||a)};static ɵcmp=(function(){let t=[[[``,8,`material-icons`,3,`iconPositionEnd`,``],[`mat-icon`,3,`iconPositionEnd`,``],[``,`matButtonIcon`,``,3,`iconPositionEnd`,``],[``,8,`material-symbols-outlined`,3,`iconPositionEnd`,``],[``,8,`material-symbols-rounded`,3,`iconPositionEnd`,``],[``,8,`material-symbols-sharp`,3,`iconPositionEnd`,``]],`*`,[[``,`iconPositionEnd`,``,8,`material-icons`],[`mat-icon`,`iconPositionEnd`,``],[``,`matButtonIcon`,``,`iconPositionEnd`,``],[``,`iconPositionEnd`,``,8,`material-symbols-outlined`],[``,`iconPositionEnd`,``,8,`material-symbols-rounded`],[``,`iconPositionEnd`,``,8,`material-symbols-sharp`]],[[``,`progressIndicator`,``]]],e=[`.material-icons:not([iconPositionEnd]), mat-icon:not([iconPositionEnd]), [matButtonIcon]:not([iconPositionEnd]), .material-symbols-outlined:not([iconPositionEnd]), .material-symbols-rounded:not([iconPositionEnd]), .material-symbols-sharp:not([iconPositionEnd])`,`*`,`.material-icons[iconPositionEnd], mat-icon[iconPositionEnd], [matButtonIcon][iconPositionEnd], .material-symbols-outlined[iconPositionEnd], .material-symbols-rounded[iconPositionEnd], .material-symbols-sharp[iconPositionEnd]`,`[progressIndicator]`];function o(i,s){i&1&&(Ac(0,`div`,2),Pc(1,3),xc())}return Bt({type:a,selectors:[[`button`,`matButton`,``],[`a`,`matButton`,``],[`button`,`mat-button`,``],[`button`,`mat-raised-button`,``],[`button`,`mat-flat-button`,``],[`button`,`mat-stroked-button`,``],[`a`,`mat-button`,``],[`a`,`mat-raised-button`,``],[`a`,`mat-flat-button`,``],[`a`,`mat-stroked-button`,``]],hostAttrs:[1,`mdc-button`],inputs:{appearance:[0,`matButton`,`appearance`]},exportAs:[`matButton`,`matAnchor`],features:[Zi],ngContentSelectors:e,decls:8,vars:5,consts:[[1,`mat-mdc-button-persistent-ripple`],[1,`mdc-button__label`],[1,`mat-mdc-button-progress-indicator-container`],[1,`mat-focus-indicator`],[1,`mat-mdc-button-touch-target`]],template:function(s,r){s&1&&(kc(t),Ih(0,`span`,0),Pc(1),Ac(2,`span`,1),Pc(3,1),xc(),Pc(4,2),vM(5,o,2,0,`div`,2),Ih(6,`span`,3)(7,`span`,4)),s&2&&(Ki(`mdc-button__ripple`,!r._isFab)(`mdc-fab__ripple`,r._isFab),Wv(5),EM(r.showProgress()?5:-1))},styles:[`.mat-mdc-button-base {
  text-decoration: none;
}
.mat-mdc-button-base .mat-icon {
  min-height: fit-content;
  flex-shrink: 0;
}
@media (hover: none) {
  .mat-mdc-button-base:hover > span.mat-mdc-button-persistent-ripple::before {
    opacity: 0;
  }
}

.mdc-button {
  -webkit-user-select: none;
  user-select: none;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 64px;
  border: none;
  outline: none;
  line-height: inherit;
  -webkit-appearance: none;
  overflow: visible;
  vertical-align: middle;
  background: transparent;
  padding: 0 8px;
}
.mdc-button::-moz-focus-inner {
  padding: 0;
  border: 0;
}
.mdc-button:active {
  outline: none;
}
.mdc-button:hover {
  cursor: pointer;
}
.mdc-button:disabled {
  cursor: default;
  pointer-events: none;
}
.mdc-button[hidden] {
  display: none;
}
.mdc-button .mdc-button__label {
  position: relative;
}

.mat-mdc-button {
  padding: 0 var(--%NS%mat-button-text-horizontal-padding, 12px);
  height: var(--%NS%mat-button-text-container-height, 40px);
  font-family: var(--%NS%mat-button-text-label-text-font, var(--%NS%mat-sys-label-large-font));
  font-size: var(--%NS%mat-button-text-label-text-size, var(--%NS%mat-sys-label-large-size));
  letter-spacing: var(--%NS%mat-button-text-label-text-tracking, var(--%NS%mat-sys-label-large-tracking));
  text-transform: var(--%NS%mat-button-text-label-text-transform);
  font-weight: var(--%NS%mat-button-text-label-text-weight, var(--%NS%mat-sys-label-large-weight));
}
.mat-mdc-button, .mat-mdc-button .mdc-button__ripple {
  border-radius: var(--%NS%mat-button-text-container-shape, var(--%NS%mat-sys-corner-full));
}
.mat-mdc-button:not(:disabled) {
  color: var(--%NS%mat-button-text-label-text-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-button[disabled], .mat-mdc-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-button-text-disabled-label-text-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
}
.mat-mdc-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}
.mat-mdc-button:has(.material-icons, .material-symbols-outlined, .material-symbols-rounded,
.material-symbols-sharp, mat-icon, [matButtonIcon]) {
  padding: 0 var(--%NS%mat-button-text-with-icon-horizontal-padding, 16px);
}
.mat-mdc-button > .mat-icon {
  margin-right: var(--%NS%mat-button-text-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-text-icon-offset, -4px);
}
[dir=rtl] .mat-mdc-button > .mat-icon {
  margin-right: var(--%NS%mat-button-text-icon-offset, -4px);
  margin-left: var(--%NS%mat-button-text-icon-spacing, 8px);
}
.mat-mdc-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-text-icon-offset, -4px);
  margin-left: var(--%NS%mat-button-text-icon-spacing, 8px);
}
[dir=rtl] .mat-mdc-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-text-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-text-icon-offset, -4px);
}
.mat-mdc-button .mat-ripple-element {
  background-color: var(--%NS%mat-button-text-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-primary) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-mdc-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-text-state-layer-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-text-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-text-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-mdc-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-text-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-mdc-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-text-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-mdc-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-button-text-touch-target-size, 48px);
  display: var(--%NS%mat-button-text-touch-target-display, block);
  left: 0;
  right: 0;
  transform: translateY(-50%);
}

.mat-mdc-unelevated-button {
  transition: box-shadow 280ms cubic-bezier(0.4, 0, 0.2, 1);
  height: var(--%NS%mat-button-filled-container-height, 40px);
  font-family: var(--%NS%mat-button-filled-label-text-font, var(--%NS%mat-sys-label-large-font));
  font-size: var(--%NS%mat-button-filled-label-text-size, var(--%NS%mat-sys-label-large-size));
  letter-spacing: var(--%NS%mat-button-filled-label-text-tracking, var(--%NS%mat-sys-label-large-tracking));
  text-transform: var(--%NS%mat-button-filled-label-text-transform);
  font-weight: var(--%NS%mat-button-filled-label-text-weight, var(--%NS%mat-sys-label-large-weight));
  padding: 0 var(--%NS%mat-button-filled-horizontal-padding, 24px);
}
.mat-mdc-unelevated-button > .mat-icon {
  margin-right: var(--%NS%mat-button-filled-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-filled-icon-offset, -8px);
}
[dir=rtl] .mat-mdc-unelevated-button > .mat-icon {
  margin-right: var(--%NS%mat-button-filled-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-filled-icon-spacing, 8px);
}
.mat-mdc-unelevated-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-filled-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-filled-icon-spacing, 8px);
}
[dir=rtl] .mat-mdc-unelevated-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-filled-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-filled-icon-offset, -8px);
}
.mat-mdc-unelevated-button .mat-ripple-element {
  background-color: var(--%NS%mat-button-filled-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-on-primary) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-mdc-unelevated-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-filled-state-layer-color, var(--%NS%mat-sys-on-primary));
}
.mat-mdc-unelevated-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-filled-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-unelevated-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-filled-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-mdc-unelevated-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-unelevated-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-unelevated-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-filled-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-mdc-unelevated-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-filled-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-mdc-unelevated-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-button-filled-touch-target-size, 48px);
  display: var(--%NS%mat-button-filled-touch-target-display, block);
  left: 0;
  right: 0;
  transform: translateY(-50%);
}
.mat-mdc-unelevated-button:not(:disabled) {
  color: var(--%NS%mat-button-filled-label-text-color, var(--%NS%mat-sys-on-primary));
  background-color: var(--%NS%mat-button-filled-container-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-unelevated-button, .mat-mdc-unelevated-button .mdc-button__ripple {
  border-radius: var(--%NS%mat-button-filled-container-shape, var(--%NS%mat-sys-corner-full));
}
.mat-mdc-unelevated-button .mat-mdc-button-progress-indicator-container {
  --%NS%mat-progress-spinner-active-indicator-color: var(--%NS%mat-button-filled-progress-active-indicator-color, var(--%NS%mat-sys-on-primary));
}
.mat-mdc-unelevated-button[disabled], .mat-mdc-unelevated-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-button-filled-disabled-label-text-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
  background-color: var(--%NS%mat-button-filled-disabled-container-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 12%, transparent));
}
.mat-mdc-unelevated-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}

.mat-mdc-raised-button {
  transition: box-shadow 280ms cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: var(--%NS%mat-button-protected-container-elevation-shadow, var(--%NS%mat-sys-level1));
  height: var(--%NS%mat-button-protected-container-height, 40px);
  font-family: var(--%NS%mat-button-protected-label-text-font, var(--%NS%mat-sys-label-large-font));
  font-size: var(--%NS%mat-button-protected-label-text-size, var(--%NS%mat-sys-label-large-size));
  letter-spacing: var(--%NS%mat-button-protected-label-text-tracking, var(--%NS%mat-sys-label-large-tracking));
  text-transform: var(--%NS%mat-button-protected-label-text-transform);
  font-weight: var(--%NS%mat-button-protected-label-text-weight, var(--%NS%mat-sys-label-large-weight));
  padding: 0 var(--%NS%mat-button-protected-horizontal-padding, 24px);
}
.mat-mdc-raised-button > .mat-icon {
  margin-right: var(--%NS%mat-button-protected-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-protected-icon-offset, -8px);
}
[dir=rtl] .mat-mdc-raised-button > .mat-icon {
  margin-right: var(--%NS%mat-button-protected-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-protected-icon-spacing, 8px);
}
.mat-mdc-raised-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-protected-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-protected-icon-spacing, 8px);
}
[dir=rtl] .mat-mdc-raised-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-protected-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-protected-icon-offset, -8px);
}
.mat-mdc-raised-button .mat-ripple-element {
  background-color: var(--%NS%mat-button-protected-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-primary) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-mdc-raised-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-protected-state-layer-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-raised-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-protected-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-raised-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-protected-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-mdc-raised-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-raised-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-raised-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-protected-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-mdc-raised-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-protected-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-mdc-raised-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-button-protected-touch-target-size, 48px);
  display: var(--%NS%mat-button-protected-touch-target-display, block);
  left: 0;
  right: 0;
  transform: translateY(-50%);
}
.mat-mdc-raised-button:not(:disabled) {
  color: var(--%NS%mat-button-protected-label-text-color, var(--%NS%mat-sys-primary));
  background-color: var(--%NS%mat-button-protected-container-color, var(--%NS%mat-sys-surface));
}
.mat-mdc-raised-button, .mat-mdc-raised-button .mdc-button__ripple {
  border-radius: var(--%NS%mat-button-protected-container-shape, var(--%NS%mat-sys-corner-full));
}
@media (hover: hover) {
  .mat-mdc-raised-button:hover {
    box-shadow: var(--%NS%mat-button-protected-hover-container-elevation-shadow, var(--%NS%mat-sys-level2));
  }
}
.mat-mdc-raised-button:focus {
  box-shadow: var(--%NS%mat-button-protected-focus-container-elevation-shadow, var(--%NS%mat-sys-level1));
}
.mat-mdc-raised-button:active, .mat-mdc-raised-button:focus:active {
  box-shadow: var(--%NS%mat-button-protected-pressed-container-elevation-shadow, var(--%NS%mat-sys-level1));
}
.mat-mdc-raised-button[disabled], .mat-mdc-raised-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-button-protected-disabled-label-text-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
  background-color: var(--%NS%mat-button-protected-disabled-container-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 12%, transparent));
}
.mat-mdc-raised-button[disabled].mat-mdc-button-disabled, .mat-mdc-raised-button.mat-mdc-button-disabled.mat-mdc-button-disabled {
  box-shadow: var(--%NS%mat-button-protected-disabled-container-elevation-shadow, var(--%NS%mat-sys-level0));
}
.mat-mdc-raised-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}

.mat-mdc-outlined-button {
  border-style: solid;
  transition: border 280ms cubic-bezier(0.4, 0, 0.2, 1);
  height: var(--%NS%mat-button-outlined-container-height, 40px);
  font-family: var(--%NS%mat-button-outlined-label-text-font, var(--%NS%mat-sys-label-large-font));
  font-size: var(--%NS%mat-button-outlined-label-text-size, var(--%NS%mat-sys-label-large-size));
  letter-spacing: var(--%NS%mat-button-outlined-label-text-tracking, var(--%NS%mat-sys-label-large-tracking));
  text-transform: var(--%NS%mat-button-outlined-label-text-transform);
  font-weight: var(--%NS%mat-button-outlined-label-text-weight, var(--%NS%mat-sys-label-large-weight));
  border-radius: var(--%NS%mat-button-outlined-container-shape, var(--%NS%mat-sys-corner-full));
  border-width: var(--%NS%mat-button-outlined-outline-width, 1px);
  padding: 0 var(--%NS%mat-button-outlined-horizontal-padding, 24px);
}
.mat-mdc-outlined-button > .mat-icon {
  margin-right: var(--%NS%mat-button-outlined-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-outlined-icon-offset, -8px);
}
[dir=rtl] .mat-mdc-outlined-button > .mat-icon {
  margin-right: var(--%NS%mat-button-outlined-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-outlined-icon-spacing, 8px);
}
.mat-mdc-outlined-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-outlined-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-outlined-icon-spacing, 8px);
}
[dir=rtl] .mat-mdc-outlined-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-outlined-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-outlined-icon-offset, -8px);
}
.mat-mdc-outlined-button .mat-ripple-element {
  background-color: var(--%NS%mat-button-outlined-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-primary) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-mdc-outlined-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-outlined-state-layer-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-outlined-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-outlined-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-mdc-outlined-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-outlined-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-mdc-outlined-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-outlined-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-mdc-outlined-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-outlined-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-mdc-outlined-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-outlined-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-mdc-outlined-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-button-outlined-touch-target-size, 48px);
  display: var(--%NS%mat-button-outlined-touch-target-display, block);
  left: 0;
  right: 0;
  transform: translateY(-50%);
}
.mat-mdc-outlined-button:not(:disabled) {
  color: var(--%NS%mat-button-outlined-label-text-color, var(--%NS%mat-sys-primary));
  border-color: var(--%NS%mat-button-outlined-outline-color, var(--%NS%mat-sys-outline));
}
.mat-mdc-outlined-button[disabled], .mat-mdc-outlined-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-button-outlined-disabled-label-text-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
  border-color: var(--%NS%mat-button-outlined-disabled-outline-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 12%, transparent));
}
.mat-mdc-outlined-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}

.mat-tonal-button {
  transition: box-shadow 280ms cubic-bezier(0.4, 0, 0.2, 1);
  height: var(--%NS%mat-button-tonal-container-height, 40px);
  font-family: var(--%NS%mat-button-tonal-label-text-font, var(--%NS%mat-sys-label-large-font));
  font-size: var(--%NS%mat-button-tonal-label-text-size, var(--%NS%mat-sys-label-large-size));
  letter-spacing: var(--%NS%mat-button-tonal-label-text-tracking, var(--%NS%mat-sys-label-large-tracking));
  text-transform: var(--%NS%mat-button-tonal-label-text-transform);
  font-weight: var(--%NS%mat-button-tonal-label-text-weight, var(--%NS%mat-sys-label-large-weight));
  padding: 0 var(--%NS%mat-button-tonal-horizontal-padding, 24px);
}
.mat-tonal-button:not(:disabled) {
  color: var(--%NS%mat-button-tonal-label-text-color, var(--%NS%mat-sys-on-secondary-container));
  background-color: var(--%NS%mat-button-tonal-container-color, var(--%NS%mat-sys-secondary-container));
}
.mat-tonal-button, .mat-tonal-button .mdc-button__ripple {
  border-radius: var(--%NS%mat-button-tonal-container-shape, var(--%NS%mat-sys-corner-full));
}
.mat-tonal-button[disabled], .mat-tonal-button.mat-mdc-button-disabled {
  cursor: default;
  pointer-events: none;
  color: var(--%NS%mat-button-tonal-disabled-label-text-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 38%, transparent));
  background-color: var(--%NS%mat-button-tonal-disabled-container-color, color-mix(in srgb, var(--%NS%mat-sys-on-surface) 12%, transparent));
}
.mat-tonal-button.mat-mdc-button-disabled-interactive {
  pointer-events: auto;
}
.mat-tonal-button > .mat-icon {
  margin-right: var(--%NS%mat-button-tonal-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-tonal-icon-offset, -8px);
}
[dir=rtl] .mat-tonal-button > .mat-icon {
  margin-right: var(--%NS%mat-button-tonal-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-tonal-icon-spacing, 8px);
}
.mat-tonal-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-tonal-icon-offset, -8px);
  margin-left: var(--%NS%mat-button-tonal-icon-spacing, 8px);
}
[dir=rtl] .mat-tonal-button .mdc-button__label + .mat-icon {
  margin-right: var(--%NS%mat-button-tonal-icon-spacing, 8px);
  margin-left: var(--%NS%mat-button-tonal-icon-offset, -8px);
}
.mat-tonal-button .mat-ripple-element {
  background-color: var(--%NS%mat-button-tonal-ripple-color, color-mix(in srgb, var(--%NS%mat-sys-on-secondary-container) calc(var(--%NS%mat-sys-pressed-state-layer-opacity) * 100%), transparent));
}
.mat-tonal-button .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-tonal-state-layer-color, var(--%NS%mat-sys-on-secondary-container));
}
.mat-tonal-button.mat-mdc-button-disabled .mat-mdc-button-persistent-ripple::before {
  background-color: var(--%NS%mat-button-tonal-disabled-state-layer-color, var(--%NS%mat-sys-on-surface-variant));
}
.mat-tonal-button:hover > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-tonal-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mat-tonal-button.cdk-program-focused > .mat-mdc-button-persistent-ripple::before, .mat-tonal-button.cdk-keyboard-focused > .mat-mdc-button-persistent-ripple::before, .mat-tonal-button.mat-mdc-button-disabled-interactive:focus > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-tonal-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mat-tonal-button:active > .mat-mdc-button-persistent-ripple::before {
  opacity: var(--%NS%mat-button-tonal-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
}
.mat-tonal-button .mat-mdc-button-touch-target {
  position: absolute;
  top: 50%;
  height: var(--%NS%mat-button-tonal-touch-target-size, 48px);
  display: var(--%NS%mat-button-tonal-touch-target-display, block);
  left: 0;
  right: 0;
  transform: translateY(-50%);
}

.mat-mdc-button,
.mat-mdc-unelevated-button,
.mat-mdc-raised-button,
.mat-mdc-outlined-button,
.mat-tonal-button {
  -webkit-tap-highlight-color: transparent;
}
.mat-mdc-button .mat-mdc-button-ripple,
.mat-mdc-button .mat-mdc-button-persistent-ripple,
.mat-mdc-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-unelevated-button .mat-mdc-button-ripple,
.mat-mdc-unelevated-button .mat-mdc-button-persistent-ripple,
.mat-mdc-unelevated-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-raised-button .mat-mdc-button-ripple,
.mat-mdc-raised-button .mat-mdc-button-persistent-ripple,
.mat-mdc-raised-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-outlined-button .mat-mdc-button-ripple,
.mat-mdc-outlined-button .mat-mdc-button-persistent-ripple,
.mat-mdc-outlined-button .mat-mdc-button-persistent-ripple::before,
.mat-tonal-button .mat-mdc-button-ripple,
.mat-tonal-button .mat-mdc-button-persistent-ripple,
.mat-tonal-button .mat-mdc-button-persistent-ripple::before {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  pointer-events: none;
  border-radius: inherit;
}
.mat-mdc-button .mat-mdc-button-ripple,
.mat-mdc-unelevated-button .mat-mdc-button-ripple,
.mat-mdc-raised-button .mat-mdc-button-ripple,
.mat-mdc-outlined-button .mat-mdc-button-ripple,
.mat-tonal-button .mat-mdc-button-ripple {
  overflow: hidden;
}
.mat-mdc-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-unelevated-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-raised-button .mat-mdc-button-persistent-ripple::before,
.mat-mdc-outlined-button .mat-mdc-button-persistent-ripple::before,
.mat-tonal-button .mat-mdc-button-persistent-ripple::before {
  content: "";
  opacity: 0;
}
.mat-mdc-button .mdc-button__label,
.mat-mdc-button .mat-icon,
.mat-mdc-unelevated-button .mdc-button__label,
.mat-mdc-unelevated-button .mat-icon,
.mat-mdc-raised-button .mdc-button__label,
.mat-mdc-raised-button .mat-icon,
.mat-mdc-outlined-button .mdc-button__label,
.mat-mdc-outlined-button .mat-icon,
.mat-tonal-button .mdc-button__label,
.mat-tonal-button .mat-icon {
  z-index: 1;
  position: relative;
}
.mat-mdc-button .mat-focus-indicator,
.mat-mdc-unelevated-button .mat-focus-indicator,
.mat-mdc-raised-button .mat-focus-indicator,
.mat-mdc-outlined-button .mat-focus-indicator,
.mat-tonal-button .mat-focus-indicator {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  border-radius: inherit;
}
.mat-mdc-button:focus-visible > .mat-focus-indicator::before,
.mat-mdc-unelevated-button:focus-visible > .mat-focus-indicator::before,
.mat-mdc-raised-button:focus-visible > .mat-focus-indicator::before,
.mat-mdc-outlined-button:focus-visible > .mat-focus-indicator::before,
.mat-tonal-button:focus-visible > .mat-focus-indicator::before {
  content: "";
  border-radius: inherit;
}
.mat-mdc-button._mat-animation-noopable,
.mat-mdc-unelevated-button._mat-animation-noopable,
.mat-mdc-raised-button._mat-animation-noopable,
.mat-mdc-outlined-button._mat-animation-noopable,
.mat-tonal-button._mat-animation-noopable {
  transition: none !important;
  animation: none !important;
}
.mat-mdc-button > .mat-icon,
.mat-mdc-unelevated-button > .mat-icon,
.mat-mdc-raised-button > .mat-icon,
.mat-mdc-outlined-button > .mat-icon,
.mat-tonal-button > .mat-icon {
  display: inline-block;
  position: relative;
  vertical-align: top;
  font-size: 1.125rem;
  height: 1.125rem;
  width: 1.125rem;
}

.mat-mdc-outlined-button .mat-mdc-button-ripple,
.mat-mdc-outlined-button .mdc-button__ripple {
  top: -1px;
  left: -1px;
  bottom: -1px;
  right: -1px;
}

.mat-mdc-unelevated-button .mat-focus-indicator::before,
.mat-tonal-button .mat-focus-indicator::before,
.mat-mdc-raised-button .mat-focus-indicator::before {
  margin: calc(calc(var(--%NS%mat-focus-indicator-border-width, 3px) + 2px) * -1);
}

.mat-mdc-outlined-button .mat-focus-indicator::before {
  margin: calc(calc(var(--%NS%mat-focus-indicator-border-width, 3px) + 3px) * -1);
}

.mat-mdc-button-progress-indicator-container {
  position: absolute;
  inset-inline-start: 0;
  inset-block-start: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
}

.mat-mdc-button-progress-indicator-shown mat-icon,
.mat-mdc-button-progress-indicator-shown [matButtonIcon],
.mat-mdc-button-progress-indicator-shown .mdc-button__label {
  visibility: hidden;
}
`,`@media (forced-colors: active) {
  .mat-mdc-button:not(.mdc-button--outlined),
  .mat-mdc-unelevated-button:not(.mdc-button--outlined),
  .mat-mdc-raised-button:not(.mdc-button--outlined),
  .mat-mdc-outlined-button:not(.mdc-button--outlined),
  .mat-mdc-button-base.mat-tonal-button,
  .mat-mdc-icon-button.mat-mdc-icon-button,
  .mat-mdc-outlined-button .mdc-button__ripple {
    outline: solid 1px;
  }
}
`],encapsulation:2})})()}return a})();function Aa(a){return a.hasAttribute(`mat-raised-button`)?`elevated`:a.hasAttribute(`mat-stroked-button`)?`outlined`:a.hasAttribute(`mat-flat-button`)?`filled`:a.hasAttribute(`mat-button`)?`text`:null}var Ia=Math.pow(2,31)-1;var ht=class{_overlayRef;instance;containerInstance;_afterDismissed=new U;_afterOpened=new U;_onAction=new U;_durationTimeoutId;_dismissedByAction=!1;constructor(n,t){this._overlayRef=t,this.containerInstance=n,n._onExit.subscribe(()=>this._finishDismiss())}dismiss(){this._afterDismissed.closed||this.containerInstance.exit(),clearTimeout(this._durationTimeoutId)}dismissWithAction(){this._onAction.closed||(this._dismissedByAction=!0,this._onAction.next(),this._onAction.complete(),this.dismiss()),clearTimeout(this._durationTimeoutId)}closeWithAction(){this.dismissWithAction()}_dismissAfter(n){this._durationTimeoutId=setTimeout(()=>this.dismiss(),Math.min(n,Ia))}_open(){this._afterOpened.closed||(this._afterOpened.next(),this._afterOpened.complete())}_finishDismiss(){this._overlayRef.dispose(),this._onAction.closed||this._onAction.complete(),this._afterDismissed.next({dismissedByAction:this._dismissedByAction}),this._afterDismissed.complete(),this._dismissedByAction=!1}afterDismissed(){return this._afterDismissed}afterOpened(){return this.containerInstance._onEnter}onAction(){return this._onAction}};var Ln=new E$1(`MatSnackBarData`);var nt=class{politeness=`polite`;announcementMessage=``;viewContainerRef;duration=0;panelClass;direction;data=null;horizontalPosition=`center`;verticalPosition=`bottom`};var Ma=(()=>{class a{static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,selectors:[[``,`matSnackBarLabel`,``]],hostAttrs:[1,`mat-mdc-snack-bar-label`,`mdc-snackbar__label`]})}return a})();var Ca=(()=>{class a{static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,selectors:[[``,`matSnackBarActions`,``]],hostAttrs:[1,`mat-mdc-snack-bar-actions`,`mdc-snackbar__actions`]})}return a})();var Da=(()=>{class a{static ɵfac=function(e){return new(e||a)};static ɵdir=xe({type:a,selectors:[[``,`matSnackBarAction`,``]],hostAttrs:[1,`mat-mdc-snack-bar-action`,`mdc-snackbar__action`]})}return a})();var Ta=(()=>{class a{snackBarRef=p(ht);data=p(Ln);action(){this.snackBarRef.dismissWithAction()}get hasAction(){return!!this.data.action}static ɵfac=function(e){return new(e||a)};static ɵcmp=(function(){function t(e,o){if(e&1){let i=NM();gc(0,`div`,1)(1,`button`,2),Oc(`click`,function(){Tm(i);let r=AM();return Mm(r.action())}),nR(2),bh()()}if(e&2){let i=AM();Wv(2),Ah(` `,i.data.action,` `)}}return Bt({type:a,selectors:[[`simple-snack-bar`]],hostAttrs:[1,`mat-mdc-simple-snack-bar`],exportAs:[`matSnackBar`],decls:3,vars:2,consts:[[`matSnackBarLabel`,``],[`matSnackBarActions`,``],[`matButton`,``,`matSnackBarAction`,``,3,`click`]],template:function(o,i){o&1&&(gc(0,`div`,0),nR(1),bh(),vM(2,t,3,1,`div`,1)),o&2&&(Wv(),Ah(` `,i.data.message,`
`),Wv(),EM(i.hasAction?2:-1))},dependencies:[zn,Ma,Ca,Da],styles:[`.mat-mdc-simple-snack-bar {
  display: flex;
}
.mat-mdc-simple-snack-bar .mat-mdc-snack-bar-label {
  max-height: 50vh;
  overflow: auto;
}
`],encapsulation:2})})()}return a})();var fe=`_mat-snack-bar-enter`;var he=`_mat-snack-bar-exit`;var Ra=(()=>{class a extends Ul{_ngZone=p(K);_elementRef=p(se$1);_changeDetectorRef=p(Tr);_platform=p(Lr);_animationsDisabled=z();snackBarConfig=p(nt);_document=p(j);_trackedModals=/* @__PURE__ */ new Set;_enterFallback;_exitFallback;_injector=p(Y);_announceDelay=150;_announceTimeoutId;_destroyed=!1;_portalOutlet;_onAnnounce=new U;_onExit=new U;_onEnter=new U;_animationState=`void`;_live;_label;_role;_liveElementId=p(Vl).getId(`mat-snack-bar-container-live-`);constructor(){super();let t=this.snackBarConfig;t.politeness===`assertive`&&!t.announcementMessage?this._live=`assertive`:t.politeness===`off`?this._live=`off`:this._live=`polite`,this._platform.FIREFOX&&(this._live===`polite`&&(this._role=`status`),this._live===`assertive`&&(this._role=`alert`))}attachComponentPortal(t){this._assertNotAttached();let e=this._portalOutlet.attachComponentPortal(t);return this._afterPortalAttached(),e}attachTemplatePortal(t){this._assertNotAttached();let e=this._portalOutlet.attachTemplatePortal(t);return this._afterPortalAttached(),e}attachDomPortal=t=>{this._assertNotAttached();let e=this._portalOutlet.attachDomPortal(t);return this._afterPortalAttached(),e};onAnimationEnd(t){t===he?this._completeExit():t===fe&&(clearTimeout(this._enterFallback),this._ngZone.run(()=>{this._onEnter.next(),this._onEnter.complete()}))}enter(){this._destroyed||(this._animationState=`visible`,this._changeDetectorRef.markForCheck(),this._changeDetectorRef.detectChanges(),this._screenReaderAnnounce(),this._animationsDisabled?Cr(()=>{this._ngZone.run(()=>queueMicrotask(()=>this.onAnimationEnd(fe)))},{injector:this._injector}):(clearTimeout(this._enterFallback),this._enterFallback=setTimeout(()=>{this._elementRef.nativeElement.classList.add(`mat-snack-bar-fallback-visible`),this.onAnimationEnd(fe)},200)))}exit(){return this._destroyed?T(void 0):(this._ngZone.run(()=>{this._animationState=`hidden`,this._changeDetectorRef.markForCheck(),this._elementRef.nativeElement.setAttribute(`mat-exit`,``),clearTimeout(this._announceTimeoutId),this._animationsDisabled?Cr(()=>{this._ngZone.run(()=>queueMicrotask(()=>this.onAnimationEnd(he)))},{injector:this._injector}):(clearTimeout(this._exitFallback),this._exitFallback=setTimeout(()=>this.onAnimationEnd(he),200))}),this._onExit)}ngOnDestroy(){this._destroyed=!0,this._clearFromModals(),this._completeExit()}_completeExit(){clearTimeout(this._exitFallback),queueMicrotask(()=>{this._onExit.next(),this._onExit.complete()})}_afterPortalAttached(){let t=this._elementRef.nativeElement,e=this.snackBarConfig.panelClass;e&&(Array.isArray(e)?e.forEach(s=>t.classList.add(s)):t.classList.add(e)),this._exposeToModals();let o=this._label.nativeElement,i=`mdc-snackbar__label`;o.classList.toggle(i,!o.querySelector(`.${i}`))}_exposeToModals(){let t=this._liveElementId,e=this._document.querySelectorAll(`body > .cdk-overlay-container [aria-modal="true"]`);for(let o=0;o<e.length;o++){let i=e[o],s=i.getAttribute(`aria-owns`);this._trackedModals.add(i),s?s.indexOf(t)===-1&&i.setAttribute(`aria-owns`,s+` `+t):i.setAttribute(`aria-owns`,t)}}_clearFromModals(){this._trackedModals.forEach(t=>{let e=t.getAttribute(`aria-owns`);if(e){let o=e.replace(this._liveElementId,``).trim();o.length>0?t.setAttribute(`aria-owns`,o):t.removeAttribute(`aria-owns`)}}),this._trackedModals.clear()}_assertNotAttached(){this._portalOutlet.hasAttached()}_screenReaderAnnounce(){this._announceTimeoutId||this._ngZone.runOutsideAngular(()=>{this._announceTimeoutId=setTimeout(()=>{if(this._destroyed)return;let t=this._elementRef.nativeElement,e=t.querySelector(`[aria-hidden]`),o=t.querySelector(`[aria-live]`);if(e&&o){let i=null;this._platform.isBrowser&&document.activeElement instanceof HTMLElement&&e.contains(document.activeElement)&&(i=document.activeElement),e.removeAttribute(`aria-hidden`),o.appendChild(e),i?.focus(),this._onAnnounce.next(),this._onAnnounce.complete()}},this._announceDelay)})}static ɵfac=function(e){return new(e||a)};static ɵcmp=(function(){let t=[`label`];function e(o,i){}return Bt({type:a,selectors:[[`mat-snack-bar-container`]],viewQuery:function(i,s){if(i&1&&Mh(s5,7)(t,7),i&2){let r;Fc(r=jc())&&(s._portalOutlet=r.first),Fc(r=jc())&&(s._label=r.first)}},hostAttrs:[1,`mdc-snackbar`,`mat-mdc-snack-bar-container`],hostVars:6,hostBindings:function(i,s){i&1&&Oc(`animationend`,function(d){return s.onAnimationEnd(d.animationName)})(`animationcancel`,function(d){return s.onAnimationEnd(d.animationName)}),i&2&&Ki(`mat-snack-bar-container-enter`,s._animationState===`visible`)(`mat-snack-bar-container-exit`,s._animationState===`hidden`)(`mat-snack-bar-container-animations-enabled`,!s._animationsDisabled)},features:[Zi],decls:6,vars:3,consts:[[`label`,``],[1,`mdc-snackbar__surface`,`mat-mdc-snackbar-surface`],[1,`mat-mdc-snack-bar-label`],[`aria-hidden`,`true`],[`cdkPortalOutlet`,``]],template:function(i,s){i&1&&(gc(0,`div`,1)(1,`div`,2,0)(3,`div`,3),FD(4,e,0,0,`ng-template`,4),bh(),Nc(5,`div`),bh()()),i&2&&(Wv(5),Sr(`aria-live`,s._live)(`role`,s._role)(`id`,s._liveElementId))},dependencies:[s5],styles:[`@keyframes _mat-snack-bar-enter {
  from {
    transform: scale(0.8);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}
@keyframes _mat-snack-bar-exit {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
.mat-mdc-snack-bar-container {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0);
  margin: 8px;
}
.mat-mdc-snack-bar-handset .mat-mdc-snack-bar-container {
  width: 100vw;
}

.mat-snack-bar-container-animations-enabled {
  opacity: 0;
}
.mat-snack-bar-container-animations-enabled.mat-snack-bar-fallback-visible {
  opacity: 1;
}
.mat-snack-bar-container-animations-enabled.mat-snack-bar-container-enter {
  animation: _mat-snack-bar-enter 150ms cubic-bezier(0, 0, 0.2, 1) forwards;
}
.mat-snack-bar-container-animations-enabled.mat-snack-bar-container-exit {
  animation: _mat-snack-bar-exit 75ms cubic-bezier(0.4, 0, 1, 1) forwards;
}

.mat-mdc-snackbar-surface {
  box-shadow: 0px 3px 5px -1px rgba(0, 0, 0, 0.2), 0px 6px 10px 0px rgba(0, 0, 0, 0.14), 0px 1px 18px 0px rgba(0, 0, 0, 0.12);
  display: flex;
  align-items: center;
  justify-content: flex-start;
  box-sizing: border-box;
  padding-left: 0;
  padding-right: 8px;
}
[dir=rtl] .mat-mdc-snackbar-surface {
  padding-right: 0;
  padding-left: 8px;
}
.mat-mdc-snack-bar-container .mat-mdc-snackbar-surface {
  min-width: 344px;
  max-width: 672px;
}
.mat-mdc-snack-bar-handset .mat-mdc-snackbar-surface {
  width: 100%;
  min-width: 0;
}
@media (forced-colors: active) {
  .mat-mdc-snackbar-surface {
    outline: solid 1px;
  }
}
.mat-mdc-snack-bar-container .mat-mdc-snackbar-surface {
  color: var(--%NS%mat-snack-bar-supporting-text-color, var(--%NS%mat-sys-inverse-on-surface));
  border-radius: var(--%NS%mat-snack-bar-container-shape, var(--%NS%mat-sys-corner-extra-small));
  background-color: var(--%NS%mat-snack-bar-container-color, var(--%NS%mat-sys-inverse-surface));
}

.mdc-snackbar__label {
  width: 100%;
  flex-grow: 1;
  box-sizing: border-box;
  margin: 0;
  padding: 14px 8px 14px 16px;
}
[dir=rtl] .mdc-snackbar__label {
  padding-left: 8px;
  padding-right: 16px;
}
.mat-mdc-snack-bar-container .mdc-snackbar__label {
  font-family: var(--%NS%mat-snack-bar-supporting-text-font, var(--%NS%mat-sys-body-medium-font));
  font-size: var(--%NS%mat-snack-bar-supporting-text-size, var(--%NS%mat-sys-body-medium-size));
  font-weight: var(--%NS%mat-snack-bar-supporting-text-weight, var(--%NS%mat-sys-body-medium-weight));
  line-height: var(--%NS%mat-snack-bar-supporting-text-line-height, var(--%NS%mat-sys-body-medium-line-height));
}

.mat-mdc-snack-bar-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  box-sizing: border-box;
}

.mat-mdc-snack-bar-handset,
.mat-mdc-snack-bar-container,
.mat-mdc-snack-bar-label {
  flex: 1 1 auto;
}

.mat-mdc-snack-bar-container .mat-mdc-button.mat-mdc-snack-bar-action:not(:disabled).mat-unthemed {
  color: var(--%NS%mat-snack-bar-button-color, var(--%NS%mat-sys-inverse-primary));
}
.mat-mdc-snack-bar-container .mat-mdc-button.mat-mdc-snack-bar-action:not(:disabled) {
  --%NS%mat-button-text-state-layer-color: currentColor;
  --%NS%mat-button-text-ripple-color: currentColor;
}
.mat-mdc-snack-bar-container .mat-mdc-button.mat-mdc-snack-bar-action:not(:disabled) .mat-ripple-element {
  opacity: 0.1;
}
`],encapsulation:2,changeDetection:1})})()}return a})();var Pa=new E$1(`mat-snack-bar-default-options`,{providedIn:`root`,factory:()=>new nt});var ss=(()=>{class a{_live=p(se);_injector=p(Y);_breakpointObserver=p(Xt);_parentSnackBar=p(a,{optional:!0,skipSelf:!0});_defaultConfig=p(Pa);_animationsDisabled=z();_snackBarRefAtThisLevel=null;simpleSnackBarComponent=Ta;snackBarContainerComponent=Ra;handsetCssClass=`mat-mdc-snack-bar-handset`;get _openedSnackBarRef(){let t=this._parentSnackBar;return t?t._openedSnackBarRef:this._snackBarRefAtThisLevel}set _openedSnackBarRef(t){this._parentSnackBar?this._parentSnackBar._openedSnackBarRef=t:this._snackBarRefAtThisLevel=t}openFromComponent(t,e){return this._attach(t,e)}openFromTemplate(t,e){return this._attach(t,e)}open(t,e=``,o){let i=l$1(l$1({},this._defaultConfig),o);return i.data={message:t,action:e},i.announcementMessage===t&&(i.announcementMessage=void 0),this.openFromComponent(this.simpleSnackBarComponent,i)}dismiss(){this._openedSnackBarRef&&this._openedSnackBarRef.dismiss()}ngOnDestroy(){this._snackBarRefAtThisLevel&&this._snackBarRefAtThisLevel.dismiss()}_attachSnackBarContainer(t,e){let o=e&&e.viewContainerRef&&e.viewContainerRef.injector,i=Y.create({parent:o||this._injector,providers:[{provide:nt,useValue:e}]}),s=new qp(this.snackBarContainerComponent,e.viewContainerRef,i),r=t.attach(s);return r.instance.snackBarConfig=e,r.instance}_attach(t,e){let o=l$1(l$1(l$1({},new nt),this._defaultConfig),e),i=this._createOverlay(o),s=this._attachSnackBarContainer(i,o),r=new ht(s,i);if(t instanceof Lt){let d=new As(t,null,{$implicit:o.data,snackBarRef:r});r.instance=s.attachTemplatePortal(d)}else{let d=this._createInjector(o,r),b=new qp(t,void 0,d);r.instance=s.attachComponentPortal(b).instance}return this._breakpointObserver.observe(cn.HandsetPortrait).pipe(Zr(i.detachments())).subscribe(d=>{i.overlayElement.classList.toggle(this.handsetCssClass,d.matches)}),o.announcementMessage&&s._onAnnounce.subscribe(()=>{this._live.announce(o.announcementMessage,o.politeness)}),this._animateSnackBar(r,o),this._openedSnackBarRef=r,this._openedSnackBarRef}_animateSnackBar(t,e){t.afterDismissed().subscribe(()=>{this._openedSnackBarRef==t&&(this._openedSnackBarRef=null),e.announcementMessage&&this._live.clear()}),e.duration&&e.duration>0&&t.afterOpened().subscribe(()=>t._dismissAfter(e.duration)),this._openedSnackBarRef?(this._openedSnackBarRef.afterDismissed().subscribe(()=>{t.containerInstance.enter()}),this._openedSnackBarRef.dismiss()):t.containerInstance.enter()}_createOverlay(t){let e=new Os;e.direction=t.direction;let o=kw(this._injector),i=t.direction===`rtl`,s=t.horizontalPosition===`left`||t.horizontalPosition===`start`&&!i||t.horizontalPosition===`end`&&i,r=!s&&t.horizontalPosition!==`center`;return s?o.left(`0`):r?o.right(`0`):o.centerHorizontally(),t.verticalPosition===`top`?o.top(`0`):o.bottom(`0`),e.positionStrategy=o,e.disableAnimations=this._animationsDisabled,rg(this._injector,e)}_createInjector(t,e){let o=t&&t.viewContainerRef&&t.viewContainerRef.injector;return Y.create({parent:o||this._injector,providers:[{provide:ht,useValue:e},{provide:Ln,useValue:t.data}]})}static ɵfac=function(e){return new(e||a)};static ɵprov=P({token:a,factory:a.ɵfac})}return a})();var jn=class a{http=p(us);guardar(n){return iC(this.http.patch(D6(`vista`),n))}static ɵfac=function(t){return new(t||a)};static ɵprov=x({token:a,factory:a.ɵfac,providedIn:`root`})};var c=[`*`];var s=class e{ancho=ns(`completo`);separacion=ns(`normal`);static ɵfac=function(a){return new(a||e)};static ɵcmp=Bt({type:e,selectors:[[`mlt-pagina`]],hostAttrs:[1,`l-pagina`],hostVars:4,hostBindings:function(a,n){a&2&&Ki(`l-pagina--ancho-limitado`,n.ancho()===`limitado`)(`l-pagina--separacion-estrecha`,n.separacion()===`estrecha`)},inputs:{ancho:[1,`ancho`],separacion:[1,`separacion`]},ngContentSelectors:c,decls:1,vars:0,template:function(a,n){a&1&&(kc(),Pc(0))},styles:[`[_nghost-%COMP%]{--%NS%pagina-padding-superior: var(--%NS%mlt-sys-padding-9);--%NS%pagina-padding-horizontal: var(--%NS%mlt-sys-padding-10);--%NS%pagina-padding-inferior: var(--%NS%mlt-sys-padding-13);--%NS%pagina-gap-normal: var(--%NS%mlt-sys-margin-8);--%NS%pagina-gap-estrecha: var(--%NS%mlt-sys-margin-7);--%NS%pagina-ancho-maximo: var(--%NS%mlt-sys-ancho-pagina);--%NS%pagina-privateState-gap: var(--%NS%pagina-gap-normal);--%NS%pagina-privateState-ancho-maximo: none;display:flex;flex-direction:column;box-sizing:border-box;padding:var(--%NS%pagina-padding-superior) var(--%NS%pagina-padding-horizontal) var(--%NS%pagina-padding-inferior);gap:var(--%NS%pagina-privateState-gap);min-width:0;max-width:var(--%NS%pagina-privateState-ancho-maximo);margin-left:auto;margin-right:auto}.l-pagina--ancho-limitado[_nghost-%COMP%]{--%NS%pagina-privateState-ancho-maximo: var(--%NS%pagina-ancho-maximo)}.l-pagina--separacion-estrecha[_nghost-%COMP%]{--%NS%pagina-privateState-gap: var(--%NS%pagina-gap-estrecha)}`]})};export{vr as A,le as C,pn as D,oe as E,z as M,zn as N,ss as O,jn as S,mn as T,dn as _,Ji as a,fn as b,On as c,Wi as d,Xa as f,ce as g,Zn as h,Hn as i,ya as j,te as k,Qo as l,Za as m,Ea as n,Ka as o,Xt as p,Ha as r,Nn as s,s as t,Wa as u,ee as v,ln as w,ft as x,fa as y};