# ÚNICO fichero que sabe de Angular y de Spring. Sale un modelo genérico (modelo.json):
#  nodos: árbol {id,padre,nombre,hoja,tipo,estado,mas,menos,antes,fich,tests}; rel/rel0: [de,a,clase,detalle] ahora y en HEAD.
import subprocess,os,re,json,sys,difflib,collections
R=sys.argv[1];D='/tmp/maqueta-mapa-2/';FA='banco/front/src/app/';BJ='banco/back/src/main/java/com/fpmislata/banco/';BR='banco/back/src/main/resources/';BT='banco/back/src/test/java/com/fpmislata/banco/'
g=lambda*a:subprocess.run(['git','-C',R,*a],capture_output=True,text=True,check=True).stdout
EXT=('.ts','.html','.scss','.java','.sql','.properties')
def vale(f): return f.endswith(EXT) and not f.endswith('package-info.java') and f.startswith((FA,BJ,BR,BT))
act=[f for f in sorted(set(g('ls-files','banco').split()+g('ls-files','-o','--exclude-standard','banco').split())) if vale(f) and os.path.exists(f'{R}/{f}')]
hd=[f for f in g('ls-tree','-r','--name-only','HEAD','banco').split() if vale(f)]
A={f:open(f'{R}/{f}').read() for f in act}; H={f:g('show','HEAD:'+f) for f in hd}
num={}
for l in g('diff','HEAD','--no-renames','--numstat','--','banco').splitlines():
    a,d,f=l.split('\t')
    if vale(f): num[f]=(int(a),int(d))
def front(p): # carpeta, componente
    s=p.split('/')
    if s[0]=='features':
        c,r=('/'.join(s[:3]),s[3:]) if s[1]=='territorio' else ('/'.join(s[:2]),s[2:])
        return c,('rutas' if r[0]=='paginas' and len(r)==2 else r[1])
    if s[0]=='shared': return ('shared/common',s[2]) if s[1]=='common' else ('shared/ui',s[3])
    if s[0]=='api': return 'api',(s[1][:-3] if s[1].endswith('.ts') else s[1])
    if len(s)==1: return 'app','app' if s[0]=='app.html' else s[0][:-3]
    return (s[0],s[1]) if s[0]=='core' else (s[0],s[1][:-3])
def es_test(f): return f.startswith(BT) or f.endswith('.spec.ts')
def nodo(f):
    if f.startswith(FA): c,n=front(f[len(FA):].replace('.spec.ts','.ts')); return 'front/'+c+'/'+n
    if f.startswith(BR): return 'back/db/'+f.split('/')[-1][:-4] if f.endswith('.sql') else 'back/'+f.split('/')[-1]
    p=f[len(BJ):].replace('internal/','') if f.startswith(BJ) else re.sub(r'Tests?\.java$','.java',f[len(BT):]).replace('internal/','')
    return 'back/'+p[:-5]
def tipo(i,f):
    if i.startswith('front'):
        for t,x in(('pagina','/paginas/'),('dialogo','/dialogos/'),('componente','/componentes/'),('componente','/common/'),('componente','/layout/')):
            if x in f and not f.endswith('.routes.ts'): return t
        return 'api' if '/app/api/' in f else 'otro'
    if f.endswith('.sql'): return 'sql'
    if '/shared/' in f: return 'otro'
    for t,x in(('modelo','/dto/|/model/|/entity/'),('mapper','/mapper/'),('controller','/controller/'),('usecase','/usecase/|/application/'),('service','/service/'),('repository','/repository/'),('dao','/dao/')):
        if re.search(x,f): return t
    return 'otro'
N={};sueltos=[]
for f in act:
    if es_test(f): continue
    i=nodo(f);o=N.setdefault(i,dict(id=i,nombre=i.split('/')[-1],hoja=1,tipo=tipo(i,f),mas=0,menos=0,antes=0,fich=[],tests=[]))
    o['fich'].append(f)
    if f in H: o['antes']=1;a,d=num.get(f,(0,0))
    else: a,d=len(A[f].splitlines()),0
    o['mas']+=a;o['menos']+=d
for f in act:
    if es_test(f):
        x=nodo(f) if nodo(f) in N else next((i for i in N if i.startswith('back') and i.split('/')[-1]==nodo(f).split('/')[-1]),None)
        (N[x]['tests'] if x else sueltos).append(f)
for i,o in N.items():
    if o['tipo']=='api' and o['nombre']!='api': o['nombre']+='-api'
    o['abre']=int(i.startswith('front') and o['tipo']=='dialogo')
# ---- relaciones de una versión
def relaciones(T):
    r=collections.defaultdict(list);ok={nodo(f) for f in T if not es_test(f)}&set(N)
    def une(a,b,c,d=None):
        if a!=b and a in ok and b in ok:
            r[a,b,c]
            if d and d not in r[a,b,c]: r[a,b,c].append(d)
    cl={f.split('/')[-1][:-5]:f for f in T if f.startswith(BJ)}
    srv={}
    for f,t in T.items():
        if f.endswith('HttpApi.java'):
            b=re.search(r'@RequestMapping\("([^"]+)"\)',t)[1]
            for v,p in re.findall(r'@(Get|Post|Put|Delete)Mapping(?:\("([^"]*)"\))?',t): srv[v.upper()+' '+b+re.sub(r'\{\w+\}','{}',p)]=nodo(f)
    crea={}
    for f,t in T.items():
        if f.endswith('.sql'):
            for x in re.findall(r'CREATE TABLE (?:IF NOT EXISTS )?`?(\w+)',t,re.I): crea[x.lower()]=nodo(f)
    sin=[]
    for f,t in T.items():
        if es_test(f): continue
        a=nodo(f)
        if f.endswith('.ts'):
            for m in re.findall(r"""(?:from|import\()\s*'(\.[^']+)'""",t):
                x=os.path.normpath(os.path.join(os.path.dirname(f),m))+'.ts'
                if x in T: une(a,nodo(x),'abre' if N[nodo(x)]['abre'] else 'usa')
            if f.endswith('-api.ts'):
                for m in re.finditer(r'apiUrl\(([^()]*(?:\(\))?[^()]*)\)',t):
                    v=re.findall(r'http\s*\.\s*(get|post|put|delete)\b|(httpResource)\b',t[:m.start()])[-1:]
                    if not v: continue
                    p=''.join('/'+(x.strip()[1:-1] if x.strip()[0]=="'" else '{}') for x in m[1].split(',')); u=(v[0][0] or 'get').upper()+' /api'+p
                    if u in srv: une(a,srv[u],'http',u)
                    else: sin.append(u)
        if f.endswith('.java'):
            cu=re.sub(r'/\*.*?\*/|//[^\n]*','',t,flags=re.S)
            imp=re.search(r'\bclass \w+[^{]*?implements ([\w, <>]+)',cu);imp=set(re.findall(r'\w+',imp[1])) if imp else set()
            dentro=set(re.findall(r'\b[A-Z]\w+',cu))
            for m in re.findall(r'import (?:static )?com\.fpmislata\.banco\.([\w.]+)',t): dentro|=set(m.split('.'))
            imps=set(re.findall(r'import (?:static )?com\.fpmislata\.banco\.[\w.]*?\.([A-Z]\w+)',t))
            for c in dentro:
                x=cl.get(c)
                if not x or x==f or not(c in imps or os.path.dirname(x)==os.path.dirname(f)): continue
                if c in imp: une(nodo(x),a,'implementa')
                else: une(a,nodo(x),'usa')
            if '/dao/impl/' in f:
                for x in re.findall(r'(?:FROM|INTO|UPDATE|JOIN)\s+(\w+)',t):
                    if x.lower() in crea: une(a,crea[x.lower()],'tabla',x.lower())
    return [[*k,v] for k,v in sorted(r.items())],sin,sorted(srv)
rel,sin,srv=relaciones(A);rel0,_,_=relaciones(H)
# ---- receta: la misma pieza en otra entidad, con los nombres cambiados
pat=re.compile(r'comunidades-autonomas|comunidad-autonoma|comunidad_autonoma|comunidad(?:es)?autonomas?|comunidad(?:es)? autónomas?|provincias?|municipios?|trabajador(?:es)?',re.I)
igual=collections.defaultdict(list)
def clave(i): return pat.sub('x',i.replace('territorio/','').replace('features/','').replace('x/','')).lower().replace('x/x','x')
for i in N: igual[clave(i)].append(i)
norma=lambda i:[pat.sub('x',l).strip() for f in N[i]['fich'] for l in A[f].splitlines() if l.strip()]
for i,o in N.items():
    n=o['mas']+o['menos'];o['estado']='igual' if not n else 'cambia' if o['antes'] else 'nuevo'
    if o['estado']=='nuevo':
        v=[(round(difflib.SequenceMatcher(None,norma(i),norma(j),autojunk=False).ratio(),2),j) for j in igual[clave(i)] if j!=i]
        if v:
            o['parecido']=max(v)
            if max(v)[0]>=.8:o['estado']='receta'
# ---- árbol. En el front, features/ y shared/ solo agrupan: se pegan al nombre de su carpeta. En el back, internal/ se salta.
C={}
NOM={'front':'front','back':'back','front/features/territorio':'features/territorio'}
def carpeta(i):
    if i in C: return
    p=i.rsplit('/',1)[0] if '/' in i else None
    if p in('front/features','front/shared'): p='front'
    C[i]=dict(id=i,padre=p,nombre=NOM.get(i) or (i[6:] if p=='front' else 'app (raíz)' if i=='front/app' else i.split('/')[-1]))
    if p: carpeta(p)
for i,o in N.items(): o['padre']=i.rsplit('/',1)[0];carpeta(o['padre'])
hijos=lambda i:[o for o in [*C.values(),*N.values()] if o['padre']==i]
for i in list(C): # carpeta con una sola hoja: se enseña la hoja
    h=hijos(i)
    if len(h)==1 and h[0].get('hoja') and C[i]['padre']: 
        h[0]['padre']=C[i]['padre']
        if i.startswith('front') and h[0]['nombre'] not in i.split('/')[-1]: h[0]['nombre']=i.split('/')[-1]+'/'+h[0]['nombre']
        del C[i]
M=dict(nodos=[*C.values(),*N.values()],rel=rel,rel0=rel0,
 estados=[['nuevo','Nuevo','#f99b1c'],['cambia','Cambiado','#5bb8f5'],['receta','Receta repetida','#7d92aa'],['igual','Sin cambios','#3a5068']],
 tipos=[['pagina','página'],['dialogo','diálogo'],['componente','componente'],['api','api'],['controller','controller'],['usecase','usecase'],['service','service'],['repository','repository'],['dao','dao'],['modelo','modelo/dto'],['mapper','mapper'],['sql','sql'],['otro','otros']],
 filas={'':[['front','back']],'front':[['front/features/territorio'],['front/shared/ui','front/features/trabajador','front/api'],['front/shared/common','hojas','front/util','front/app']],'front/features/territorio':[['front/features/territorio/'+e for e in('comunidad-autonoma','provincia','municipio')]]},
 cerradas=['back'],auxiliares=['front/util','front/app'])
json.dump(M,open(D+'modelo.json','w'),ensure_ascii=False)
json.dump({f:dict(actual=A.get(f),head=H.get(f)) for f in act if not f in sueltos},open(D+'ficheros.json','w'),ensure_ascii=False)
print('hojas',len(N),'carpetas',len(C),'rel',collections.Counter(r[2] for r in rel));print('estados',collections.Counter((i.split('/')[0],o['estado']) for i,o in N.items()))
print('http',[(r[0],r[1],r[3]) for r in rel if r[2]=='http']);print('URL del front sin back',sin,'| del back sin front',[s for s in srv if not any(s in r[3] for r in rel if r[2]=='http')])
print('tests sin nodo',sueltos);print('receta no',[(i,o['parecido']) for i,o in N.items() if o['estado']=='nuevo' and 'parecido' in o]);print('nuevos sin pareja',[i for i,o in N.items() if o['estado']=='nuevo' and 'parecido' not in o])
print('borrados',[f for f in hd if f not in A]);print([ (c['id'],c['nombre'],len(hijos(c['id']))) for c in C.values()])
print('tabla',[r for r in rel if r[2]=='tabla']);print([r[:2] for r in rel if r[2]=='implementa'])
