# Junta modelo + código + lo escrito a mano (pantallas, qué mirar, líneas elegidas, recorridos) en mapa.html
import json,base64,sys
R=sys.argv[1];D='/tmp/maqueta-mapa-2/';d=json.load(open(D+'modelo.json'));F=json.load(open(D+'ficheros.json'))
N={n['id']:n for n in d['nodos']};T='front/features/territorio/';U='front/shared/ui/';B='back/territorio/'
def linea(k,suf,marca,n=1):
    f=next(x for x in N[k]['fich'] if x.endswith(suf));l=F[f]['actual'].split('\n')
    c=[i for i,x in enumerate(l) if marca in x];assert c,(k,marca)
    b=l[c[0]:c[0]+n];q=min(len(x)-len(x.lstrip()) for x in b if x.strip())
    return dict(r=f,a=c[0]+1,b=c[0]+n,f=f.split('/')[-1]+':'+str(c[0]+1),l=[x[q:] for x in b])
def cod(k,suf,ancla,n,t,p,m): return dict(linea(k,suf,ancla,n),t=t,p=p,m=m)
d['codigo']={
T+'municipio/municipio-listado':cod(T+'municipio/municipio-listado','listado.ts','readonly pagina = linkedSignal',2,'El filtro manda sobre la página','Cambias el filtro, la página vuelve a 0 y se pide sola.','computation: () => 0'),
T+'provincia/provincia-detalle':cod(T+'provincia/provincia-detalle','detalle.ts','this.recursoMunicipios.reload();',1,'Al volver, solo se recargan los hijos','','this.recursoMunicipios.reload();'),
T+'municipio/municipio-detalle':cod(T+'municipio/municipio-detalle','service.ts','async open(',1,'Un diálogo con dos entradas','Con padre, la provincia sale fija. Sin padre, se elige.','padre?: MunicipioPadre'),
U+'recurso':cod(U+'recurso','recurso.ts','computation: ({ valor',1,'Mientras carga, sigue lo anterior','Por eso la tabla no parpadea al cambiar de página.','previa?.value')}
P=[('01-menu','Menú'),('02-comunidades','Comunidades'),('03-comunidad-detalle','Una comunidad'),('04-provincia-dentro','Una provincia'),('05-municipio-dentro','Un municipio'),('06-provincias','Provincias'),('07-municipios','Municipios'),('08-municipio-suelto','Municipio suelto')]
ML='front/shared/common/main-layout';ca=T+'comunidad-autonoma/comunidad-autonoma-';pr=T+'provincia/provincia-';mu=T+'municipio/municipio-'
raiz=[[ML,'front/features/inicio/inicio'],[ML,ca+'listado'],[ca+'detalle'],[pr+'detalle'],[mu+'detalle'],[ML,pr+'listado'],[ML,mu+'listado'],[mu+'detalle']]
C='front/shared/common/';AB='abre'
# zona: x,y,ancho,alto,componente,rótulo,texto del botón que lo abre (si no se ve en la captura, sino que se abre)
Z=[[[0,0,1280,64,C+'cabecera'],[0,66,240,534,C+'menu-lateral'],[256,84,330,32,U+'texto']],
[[264,88,320,42,U+'titulo'],[1022,89,234,39,ca+'detalle','','Nueva comunidad autónoma'],[264,152,992,644,ca+'tabla']],
[[344,180,592,136,ca+'formulario'],[788,337,148,39,pr+'detalle','','Nueva provincia'],[344,392,592,208,pr+'tabla']],
[[344,140,300,48,U+'campo-lectura'],[344,196,592,138,pr+'formulario'],[784,354,152,39,mu+'detalle','','Nuevo municipio'],[344,404,592,242,mu+'tabla']],
[[384,298,300,48,U+'campo-lectura'],[384,354,512,138,mu+'formulario']],
[[264,88,200,42,U+'titulo'],[1109,89,147,39,pr+'detalle','','Nueva provincia'],[264,152,992,644,pr+'tabla']],
[[264,146,212,62,pr+'selector'],[492,146,212,62,U+'campo-edicion'],[1104,89,152,39,mu+'detalle','','Nuevo municipio'],[264,232,992,500,mu+'tabla'],[560,752,400,48,U+'paginador','paginador, más abajo']],
[[384,288,512,62,pr+'selector'],[384,360,512,134,mu+'formulario']]]
NOTA={0:'No es una pantalla propia: es el marco (main-layout) con la bienvenida (inicio) dentro.'}
# cada zona se comprueba con las plantillas: su etiqueta está en el html del componente raíz (o dentro de él), o un botón suyo lo abre
import re
SEL={}
for n in d['nodos']:
    for f in n.get('fich',[]):
        m=f.endswith('.ts') and re.search(r"selector:\s*'(mlt-[\w-]+)'",F[f]['actual'])
        if m: SEL[m[1]]=n['id']
html=lambda k:''.join(F[f]['actual'] for f in N[k]['fich'] if f.endswith('.html'))
def dentro(ks):
    v,q=set(ks),list(ks)
    while q:
        for t in re.findall(r'<(mlt-[\w-]+)',html(q.pop())):
            if t in SEL and SEL[t] not in v: v.add(SEL[t]);q.append(SEL[t])
    return v
for i,zs in enumerate(Z):
    de=dentro(raiz[i])
    for z in zs:
        if len(z)>6: assert z[6] in html(raiz[i][-1]) and any(r[0]==raiz[i][-1] and r[1]==z[4] and r[2]=='abre' for r in d['rel']),(i,z)
        else: assert z[4] in de,(i,z)
print('zonas comprobadas con las plantillas:',sum(map(len,Z)))
# ---- Vistas: TODO lo que se enseña aparte del mapa entero son datos con la misma forma (las pinta el motor, sin código propio)
#  g grupo · n nombre · ej ejemplo · ab carpetas abiertas · ver componentes · fl flechas sueltas · pasos [x,y,frase,+código] · rot rótulos «+»
#  cap {i imagen, rec recorte, z zonas, ir componente raíz} · igual [[título,texto]] · nota
d['img']=['data:image/png;base64,'+base64.b64encode(open(f'{R}/target/arquitectura/capturas/{f}.png','rb').read()).decode() for f,_ in P]
d['filas'].update({'back':[['back/territorio'],['back/db','back/trabajador','back/sesion','back/shared']],B[:-1]:[[B+'controller',B+'usecase'],[B+'persistence',B+'domain']],B+'persistence':[[B+'persistence/dao',B+'persistence/repository'],[B+'persistence/entity',B+'persistence/mapper']]})
rel={};[rel.setdefault((a,b),[]).append((c,x)) for a,b,c,x in d['rel']]
def hay(a,b): return (a,b) in rel or any((a,i) in rel and any(c=='implementa' for c,_ in rel.get((i,b),[])) for i in N)
def padres(ks,pref=''):
    s=set()
    for k in ks:
        if not k.startswith(pref): continue
        k=N[k].get('padre')
        while k: s.add(k);k=N[k].get('padre')
    return sorted(s)
def vista(g,n,ver=(),pasos=(),fl=(),**o):
    ps=[]
    for p in pasos:
        x,y,t,k,suf,m,*r=p;c=linea(k,suf,m,*(r[:1] or [1]))
        ps.append(dict(c,x=x,y=y,t=t,k=k,m=r[1] if len(r)>1 else m))
        if x: assert hay(x,y) or hay(y,x),('salto sin relación',x,y)
    for a,b in fl: assert hay(a,b),('flecha sin relación',a,b)
    ver=sorted({*ver,*(k for p in ps for k in(p['x'],p['y']) if k),*(k for f in fl for k in f)})
    for k in ver: assert N[k].get('hoja'),k
    for k in o.get('rot',{}): assert k in ver,k
    v=dict(g=g,n=n,ver=ver,pasos=ps,fl=[list(f) for f in fl],ab=padres(ver,o.pop('abre','')),**o)
    return v
REC=[[0,0,1280,640],[240,64,1040,600],[328,90,624,490],[328,60,624,604],[368,190,544,420],[240,64,1040,600],[240,64,1040,740],[368,180,544,440]]
cap=lambda i,z=None,rec=None: dict(i=i,rec=rec or REC[i],z=Z[i] if z is None else [Z[i][j] for j in z],ir=raiz[i][-1])
api='front/api/';HT=B+'controller/MunicipioHttpApi';CT=B+'controller/MunicipioController';UC=B+'usecase/MunicipioUseCase';SE=B+'domain/service/impl/MunicipioServiceImpl';RE=B+'persistence/repository/MunicipioRepositoryImpl';DA=B+'persistence/dao/impl/MunicipioDaoImpl';SQ='back/db/V4__territorio'
J='.java';ml,mt,md,ma=mu+'listado',mu+'tabla',mu+'detalle',api+'municipio'
pagina=[(None,ml,'Cambias un filtro: vuelve a la página 0',ml,'listado.ts','readonly pagina = linkedSignal',1,'computation: () => 0'),
(ml,ma,'Pide una página con los filtros',ma,'-api.ts',"url: apiUrl('Municipio', 'pagina')",1,"'pagina'"),
(ma,HT,'Entra en el back por GET /pagina',HT,J,'@GetMapping("/pagina")',2),
(HT,CT,'Pasa los datos y traduce la respuesta',CT,J,'useCase.listarPagina('),
(CT,UC,'Abre la transacción',UC,J,'return service.listarPagina'),
(UC,SE,'Si la página ya no existe, da la última',SE,J,'Math.min(pagina, ultima)'),
(SE,RE,'Convierte las filas en municipios',RE,J,'return dao.findPagina'),
(RE,DA,'SQL: solo las filas de esa página',DA,J,'LIMIT :tamanyo OFFSET :desde')]
guarda=[(None,md,'Pulsas Guardar y el formulario es válido',md,'detalle.ts','this.municipioApi.modificar('),
(md,ma,'Manda el municipio por PUT',ma,'-api.ts','this.http.put<'),(ma,HT,'Entra en el back por PUT /{id}',HT,J,'@PutMapping("/{id}")'),
(HT,CT,'Pasa los datos y traduce la respuesta',CT,J,'useCase.modificar(id'),(CT,UC,'Abre la transacción',UC,J,'return service.modificar'),
(UC,SE,'Aquí están las reglas de negocio',SE,J,'validar(datos, actual);'),(SE,RE,'Convierte el municipio en fila',RE,J,'dao.update('),
(RE,DA,'Cambia la fila',DA,J,'UPDATE municipio SET'),(DA,SQ,'La tabla que queda cambiada',SQ,'.sql','CREATE TABLE municipio')]
pd,pl,ps_=pr+'detalle',pr+'listado',pr+'selector';cl,ct_,cd_,cf,cap_=ca+'listado',ca+'tabla',ca+'detalle',ca+'formulario',api+'comunidad-autonoma'
d['vistas']=[
vista('Arquitectura','Listado por páginas',ej='municipio',cap=cap(6,[0,1,4]),
 pasos=pagina+[(ml,U+'paginador','Con el total que vuelve, pinta las páginas',ml,'listado.html','<mlt-paginador',1,'[total]="p.total"')],
 fl=[(ml,ps_),(ml,U+'campo-edicion')],
 rot={ps_:'+ provincia-selector',U+'campo-edicion':'+ campo-edicion',U+'paginador':'+ paginador',ma:'municipio-api + /pagina',HT:'MunicipioHttpApi + /pagina',CT:'MunicipioController +',UC:'MunicipioUseCase +',SE:'MunicipioServiceImpl + total',RE:'MunicipioRepositoryImpl +',DA:'MunicipioDaoImpl + LIMIT'},
 igual=[['+','lo que el listado normal (provincia) no tiene'],['Igual en','ninguno más'],['Salvo','municipio no deja pedirlos todos: sin página, exige la provincia']]),
vista('Arquitectura','Padre e hijos',ej='provincia',cap=dict(cap(3,[1,2,3])),
 pasos=[(pd,ma,'Pide los hijos, aparte del padre',pd,'detalle.ts','readonly recursoMunicipios',1,'getMunicipiosDeProvincia(this.id)'),
 (pd,mt,'Los pinta con la tabla del hijo',pd,'detalle.html','<mlt-municipio-tabla',1,'<mlt-municipio-tabla'),
 (pd,md,'Abre el diálogo del hijo y le pasa el padre',pd,'detalle.ts','this.municipioDetalle.open(',1,'padre'),
 (md,pd,'Si devuelve true, recarga solo los hijos',pd,'detalle.ts','this.recursoMunicipios.reload()')],
 fl=[(pd,pr+'formulario'),(ma,HT)],abre='front',
 igual=[['Igual en','comunidad-autonoma, con provincias dentro'],['Salvo','municipio: tiene padre, pero no hijos'],['No','trabajador: ni padre ni hijos']]),
vista('Arquitectura','Listado y detalle',ej='comunidad-autonoma',cap=cap(1,[1,2]),
 pasos=[(cl,cap_,'El listado pide todas las filas',cl,'listado.ts','readonly recursoListado'),
 (cl,ct_,'Las pinta en su tabla',cl,'listado.html','<mlt-comunidad-autonoma-tabla',1,'(filaPulsada)="abrir($event)"'),
 (cl,cd_,'Pulsas una fila: abre el diálogo',cl,'listado.ts','this.comunidadAutonomaDetalle.open('),
 (cd_,cap_,'El diálogo guarda',cd_,'detalle.ts','this.comunidadAutonomaApi.modificar('),
 (cd_,cl,'Si devuelve true, recarga la lista',cl,'listado.ts','this.recursoListado.reload()')],
 fl=[(cd_,cf),(cap_,B+'controller/ComunidadAutonomaHttpApi')],abre='front',
 igual=[['Igual en','trabajador (el primero) y provincia'],['Salvo','municipio: su listado va por páginas']]),
vista('Recorridos','Filtrar municipios',cap=cap(6,[0,1]),pasos=pagina+[(DA,SQ,'La tabla de la que salen',SQ,'.sql','CREATE TABLE municipio')],fl=[(ml,ps_),(ml,U+'campo-edicion')]),
vista('Recorridos','Guardar un municipio',cap=cap(4,[1]),pasos=guarda,fl=[(md,mu+'formulario')])]
def llega(ks):
    v,q=set(ks),list(ks)
    while q:
        k=q.pop()
        for a,b,c,_ in d['rel']:
            if a==k and c!='abre' and b not in v:
                v.add(b)
                if c!='http': q.append(b)
    return v
for i,(f,n) in enumerate(P):
    u=raiz[i][-1];ot=[f'«{P[j][1]}»' for j in range(len(P)) if j!=i and raiz[j][-1]==u]
    d['vistas'].append(vista('Pantallas',n,llega(raiz[i])|{z[4] for z in Z[i]},cap=cap(i),raiz=raiz[i],abre='front',nota=NOTA.get(i) or (ot and 'Mismo componente que '+' y '.join(ot)+'.') or None))
d['mirar']=[['Las tres carpetas se necesitan en los dos sentidos','El padre abre el diálogo del hijo; el hijo usa el selector del padre.',{'foco':T[:-1]}],['municipio-listado no sigue la receta','Es el único con filtros y páginas.',{'sel':mu+'listado'}],['shared/ui cambia para todos','Cinco cambiados, que trabajadores ya usaba, y tres nuevos.',{'foco':U[:-1]}]]
d['src']=json.load(open(D+'resaltado.json'));d['dif']=json.load(open(D+'diferencias.json'))
open(D+'mapa.html','w').write(open(D+'plantilla.html').read().replace('/*DATOS*/',json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')))
