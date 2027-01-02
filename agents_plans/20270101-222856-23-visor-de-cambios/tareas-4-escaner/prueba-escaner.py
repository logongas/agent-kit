# Prueba del escáner, hecha al escribir el plan. NO es el código que hay que entregar: sirve para ver que las reglas del
# anexo 4 dan los números de la rama 23 y para consultar las expresiones regulares y las trampas ya resueltas.
#   python3 -B montar-foto.py ../diseno/referencias/prototipo.html <carpeta nueva>
#   python3 -B prueba-escaner.py <carpeta nueva>/repo <carpeta nueva>/config.json <carpeta nueva>/D.json
# Da: 156 piezas, 46 carpetas, 64 iguales, 47 recetas, 25 nuevas, 20 cambiadas, 399 relaciones (184 antes), 24 peticiones
# http unidas y ninguna suelta, y las mismas piezas visibles en las 8 pantallas que el prototipo. Tarda 0,2 s.
# No hace: nada de la línea de órdenes, renombrados entre piezas, --actual, avisos, `en`, ni las comprobaciones.
from __future__ import annotations
import json,os,re,subprocess,sys,collections,difflib,posixpath,unicodedata,tempfile,time
t0=time.time()
R,CF=sys.argv[1:3];cfg=json.load(open(CF))
env=dict(os.environ,GIT_OPTIONAL_LOCKS='0')
g=lambda*a,**k:subprocess.run(['git','-C',R,*a],capture_output=True,check=True,env=env,**k).stdout
base='HEAD'
antes_r=[x for x in g('ls-tree','-r','-z','--name-only',base).decode().split('\0') if x]
ahora_r=sorted({x for x in g('ls-files','-z','--cached','--others','--exclude-standard').decode().split('\0') if x and os.path.lexists(f'{R}/{x}')})
def blobs(rs):
    o=g('cat-file','--batch',input=''.join(f'{base}:{r}\n' for r in rs).encode());i=0;d={}
    for r in rs:
        j=o.index(b'\n',i);n=int(o[i:j].split()[2]);d[r]=o[j+1:j+1+n];i=j+n+2
    return d
def recon(r,raiz):
    if raiz['adaptador']=='angular':
        for e,l in(('.ts','angular-ts'),('.html','angular-html'),('.scss','scss')):
            if r.endswith(e): return l,r.endswith('.spec.ts')
    elif not r.endswith('package-info.java'):
        for e,l in(('.java','java'),('.sql','sql'),('.properties','properties')):
            if r.endswith(e): return l,False
def raiz_de(r):
    for z in cfg['raices']:
        if r.startswith(z['ruta']+'/'): return z,r[len(z['ruta'])+1:],False
        if z.get('tests') and r.startswith(z['tests']+'/'): return z,r[len(z['tests'])+1:],True
A=blobs(antes_r);B={r:open(f'{R}/{r}','rb').read() for r in ahora_r}
dist={r for r in {*A,*B} if A.get(r)!=B.get(r)}
# numstat con --no-index
num={};ren={}
with tempfile.TemporaryDirectory() as d:
    for s,V in(('a',A),('b',B)):
        os.makedirs(f'{d}/{s}')
        for r in dist:
            if r in V: os.makedirs(os.path.dirname(f'{d}/{s}/{r}'),exist_ok=True);open(f'{d}/{s}/{r}','wb').write(V[r])
    p=subprocess.run(['git','diff','--no-index','-M','--numstat','-z','--','a','b'],cwd=d,capture_output=True,env=env);print('rc',p.returncode,p.stderr[:200])
    L=p.stdout.decode().split('\0');i=0
    print(L[:8])
    while i<len(L) and L[i]:
        m,n,f=L[i].split('\t')
        if f: a=b=f;i+=1
        else: a,b=L[i+1],L[i+2];i+=3
        q=lambda x:None if x=='/dev/null' else x[2:]
        a,b=q(a),q(b);num[b or a]=(0 if m=='-' else int(m),0 if n=='-' else int(n))
        if a and b and a!=b: ren[b]=a
print('distintos',len(dist),'num',len(num),'ren',ren)
txt=lambda b:b.decode('utf-8')
# piezas
SUF={'.spec.ts':1}
def sinext(n,ang):
    if ang:
        for e in('.spec.ts','.ts','.html','.scss'):
            if n.endswith(e): return n[:-len(e)]
    return n if n.endswith('.properties') else n.rsplit('.',1)[0]
T_ANG={'paginas':'pagina','dialogos':'dialogo','componentes':'componente','api':'api'}
SP=['controller','usecase','service','repository','dao','mapper','dto','model','entity']
pieza={};info={};test_de={};sinp=[];leng={}
todas=sorted({*A,*B})
for z in cfg['raices']:
    ang=z['adaptador']=='angular';mias=[]
    for r in todas:
        q=raiz_de(r)
        if q and q[0] is z:
            k=recon(r,z)
            if k: leng[r]=k[0];mias.append((r,q[1],k[1] or q[2],q[2]))
    dirs=collections.defaultdict(list);sub=set()
    for r,x,t,ft in mias:
        d=posixpath.dirname(x)
        if not ft: dirs[d].append(posixpath.basename(x))
        while d: d=posixpath.dirname(d);sub.add(d)
    for r,x,t,ft in mias:
        if ft: continue
        d,n=posixpath.split(x);cs=d.split('/') if d else []
        if ang and d and d not in sub and any(f.startswith(cs[-1]) for f in dirs[d]): nom=cs[-1];cp=cs[:-1];una=1
        else: nom=sinext(n,ang);cp=cs;una=0
        if ang: tp=next((T_ANG[c] for c in reversed(cp) if c in T_ANG),'otro') if not n.endswith('x') else 'otro'
        else: tp='sql' if n.endswith('.sql') else next((c for c in reversed(cp) if c in SP),'otro')
        vis=nom+'-api' if ang and tp=='api' and una and cp==['api'] else nom
        raw=cp or ([z['nombres']['.']] if '.' in z.get('nombres',{}) else [])
        ids=[c for c in raw if c not in z.get('omitir',[])]
        i='/'.join([z['nodo'],*ids,nom])
        if t: test_de[r]=i;continue
        pieza[r]=i;o=info.setdefault(i,dict(id=i,nombre=vis,tipo=tp,ficheros=[],tests=[],z=z,nom=nom));o['ficheros'].append(r)
    for r,x,t,ft in mias:
        if not ft: continue
        n=re.sub(r'(Tests?|IT)$','',posixpath.basename(x)[:-5])
        c=[i for i,o in info.items() if o['z'] is z and o['nom']==n]
        if len(c)==1: test_de[r]=c[0]
        else: sinp.append(r)
for r,i in test_de.items():
    if i in info: info[i]['tests'].append(r)
    else: sinp.append(r)
def orden(o):
    def k(r):
        n=posixpath.basename(r);return({o['nom']+'.ts':0,o['nom']+'.html':1,o['nom']+'.scss':2}.get(n,3),n)
    o['ficheros'].sort(key=k)
for o in info.values(): orden(o)
print('piezas',len(info),'sin pieza',sinp)
for i,o in info.items():
    o['en']={(1,0):'antes',(0,1):'ahora',(1,1):'ambas'}[(int(any(f in A or f in ren for f in o['ficheros'])),int(any(f in B for f in o['ficheros'])))]
    o['mas']=sum(num.get(f,(0,0))[0] for f in o['ficheros']);o['menos']=sum(num.get(f,(0,0))[1] for f in o['ficheros'])
    o['estado']='borrado' if o['en']=='antes' else 'nuevo' if o['en']=='ahora' else 'cambiado' if any(f in num for f in o['ficheros']) else 'igual'
# receta
sina=lambda s:''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c))
def plur(w): return '-'.join(x+('s' if x[-1] in'aeiou' else 'es') for x in w.split('-'))
def formas(w):
    p=w.split('-');C=[x.capitalize() for x in p]
    return {w,'_'.join(p),'_'.join(p).upper(),p[0]+''.join(C[1:]),''.join(C),''.join(p),' '.join(p),' '.join([C[0],*p[1:]]),' '.join(C),' '.join(p).upper()}
fam=collections.defaultdict(set)
for z in cfg['raices']:
    for r in todas:
        q=raiz_de(r)
        if not q or q[0] is not z or q[2] or r not in leng or r in test_de: continue
        x=q[1];d=posixpath.dirname(x)
        while d:
            rel=x[len(d)+1:];fam[z['ruta']+'/'+d].add(rel);d=posixpath.dirname(d)
def patron(w): 
    fs=sorted(formas(w)|formas(plur(w)),key=lambda s:(-len(s),s));return re.compile('|'.join(map(re.escape,fs)))
def norm(c):
    w=posixpath.basename(c);p=patron(w);return {p.sub('*',re.sub(r'\.[^/.]*$','',x)) for x in fam[c]}
ent={}
por=collections.defaultdict(list)
for c in fam: por[posixpath.dirname(c)].append(c)
for hs in por.values():
    for a in hs:
        for b in hs:
            if a<b:
                x,y=norm(a),norm(b);k=min(x,y,key=len)
                if len(k)>=2 and(x<=y or y<=x):
                    for c in(a,b):
                        if posixpath.basename(c) not in SP: ent[posixpath.basename(c)]=plur(posixpath.basename(c))
print('entidades',ent)
tf={}
for s,p in ent.items():
    for f in formas(s)|formas(p): tf[f]=1
PT=re.compile('|'.join(map(re.escape,sorted(tf,key=lambda s:(-len(s),s)))))
m=lambda s:PT.sub('\0',sina(s))
T1={r:txt(B[r]) for r in B if r in pieza};T0={r:txt(A[r]) for r in A if r in pieza}
nor={}
def lin(i):
    if i not in nor: nor[i]=[m(l).strip() for f in info[i]['ficheros'] if f in T1 for l in T1[f].splitlines() if l.strip()]
    return nor[i]
her=collections.defaultdict(list)
for i in info: her[m(i)].append(i)
for i,o in info.items():
    if o['estado']!='nuevo': continue
    v=[(-round(difflib.SequenceMatcher(None,lin(i),lin(j),autojunk=False).ratio(),2),j) for j in her[m(i)] if j!=i and info[j]['en']!='antes']
    if v:
        o['receta']=min(v)
        if -min(v)[0]>=.8:o['estado']='receta'
print(collections.Counter(o['estado'] for o in info.values()),{k.split('/')[-1]:info[k].get('receta') for k in info if k.split('/')[-1] in('provincia-selector','municipio-tabla','MunicipioController','municipio','MunicipioHttpApi','municipio-listado')})
# arbol
C={}
for z in cfg['raices']:
    for i,o in info.items():
        if o['z'] is not z: continue
        ps=i.split('/')[:-1];acc=[];pend=[];padre=None
        for k,c in enumerate(ps):
            acc.append(c);ide='/'.join(acc)
            if k and c in z.get('agrupar',[]): pend.append(c);continue
            C.setdefault(ide,dict(id=ide,padre=padre,nombre='/'.join([*pend,c])));pend=[];padre=ide
        o['padre']=padre
hij=lambda i:[o for o in [*C.values(),*info.values()] if o['padre']==i]
for i in sorted(C,key=lambda s:-s.count('/')):
    c=C[i]
    if c['padre'] is None: continue
    h=hij(i)
    if len(h)==1 and h[0]['id'] in info:
        u=i.split('/')[-1];h[0]['padre']=c['padre']
        if u not in h[0]['nombre']:h[0]['nombre']=u+'/'+h[0]['nombre']
        del C[i]
    elif len(h)==1: h[0]['padre']=c['padre'];h[0]['nombre']=c['nombre']+'/'+h[0]['nombre'];del C[i]
print('carpetas',len(C))
D=json.load(open(sys.argv[3]))
vp={n['id'] for n in D['nodos'] if n.get('hoja')};vc={n['id']:n['nombre'] for n in D['nodos'] if not n.get('hoja')}
print('piezas distintas',vp^set(info));print('carpetas distintas',set(vc)^set(C));print([(c,vc[c],C[c]['nombre']) for c in C if c in vc and vc[c]!=C[c]['nombre']])
vn={n['id']:n for n in D['nodos'] if n.get('hoja')}
print('nombres',[(i,vn[i]['nombre'],o['nombre']) for i,o in info.items() if i in vn and vn[i]['nombre']!=o['nombre']])
print('estado',[(i,vn[i]['estado'],o['estado']) for i,o in info.items() if i in vn and vn[i]['estado'].replace('cambia','cambiado')!=o['estado']])
print('tipos',collections.Counter((vn[i]['tipo'],o['tipo']) for i,o in info.items() if i in vn))
print('lineas',[(i,vn[i]['mas'],vn[i]['menos'],o['mas'],o['menos']) for i,o in info.items() if i in vn and (vn[i]['mas'],vn[i]['menos'])!=(o['mas'],o['menos'])])
print('t',time.time()-t0)

# relaciones
def sin_com(t): return re.sub(r'/\*.*?\*/|//[^\n]*','',t,flags=re.S)
raizp={r:raiz_de(r)[0] for r in leng}
def relac(T):
    rel=collections.defaultdict(list);fl={}
    def une(a,b,c,f,d=None):
        if a==b: return
        k=(a,b,c);o=['no','directo','inverso'];fl[k]=f if k not in fl or o.index(f)>o.index(fl[k]) else fl[k];rel[k]
        if d and d not in rel[k]: rel[k].append(d)
    ll=[];at=[]
    for z in cfg['raices']:
        X={r:t for r,t in T.items() if raizp[r] is z}
        if z['adaptador']=='angular':
            for f,t in X.items():
                if not f.endswith('.ts'): continue
                for mm in re.finditer(r"""(?:import\s+(type\s+)?([^;'"]*?)\s*from\s*|import\(\s*|import\s+|export\s+[^;'"]*?from\s*)['"](\.[^'"]+)['"]""",t):
                    x=posixpath.normpath(posixpath.join(posixpath.dirname(f),mm[3]))+'.ts'
                    if x not in X: print('IMPORT SIN DESTINO',f,mm[3]);continue
                    b=pieza[x];nom=re.findall(r'[A-Za-z_$][\w$]*',re.sub(r'\bas\s+\w+','',mm[2] or ''))
                    no=bool(mm[1]) or x.endswith('.model.ts') or (nom and all(re.search(r'\b(?:interface|type)\s+'+n+r'\b',X[x]) or n=='type' for n in nom))
                    une(pieza[f],b,'abre' if info[b]['tipo']=='dialogo' else 'usa','no' if no else 'directo')
                for mm in re.finditer(r'(?:\bhttp\s*\.\s*(get|post|put|patch|delete)\b|\b(httpResource)\b)',t):
                    resto=t[mm.end():];h=re.search(r'\bhttp\s*\.\s*(?:get|post|put|patch|delete)\b|\bhttpResource\b',resto);tro=resto[:h.start()] if h else resto
                    u=None
                    for fn,pre in z.get('urls',{}).items():
                        k=re.search(r'\b'+fn+r'\(',tro)
                        if k:
                            n=1;j=k.end()
                            while n: n+={'(':1,')':-1}.get(tro[j],0);j+=1
                            ar=[];prof=0;ac=''
                            for ch in tro[k.end():j-1]:
                                if ch in '([{':prof+=1
                                if ch in ')]}':prof-=1
                                if ch==',' and not prof: ar.append(ac);ac=''
                                else: ac+=ch
                            ar.append(ac);u=pre+''.join('/'+(y.strip()[1:-1] if y.strip()[0] in "'\"" else '{}') for y in ar if y.strip())
                    if u: ll.append((pieza[f],(mm[1] or 'get').upper()+' '+u))
                    else: print('llamada sin url',f,tro[:60].replace('\n',' '))
    cl={}
    for f in T:
        if f.endswith('.java'): cl[f]=posixpath.basename(f)[:-5]
    paq={f:(re.search(r'^package\s+([\w.]+)',T[f],re.M) or [0,''])[1] for f in cl};fq={paq[f]+'.'+cl[f]:f for f in cl}
    crea={}
    for f,t in T.items():
        if f.endswith('.sql'):
            for x in re.findall(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)',t,re.I): crea[x.lower()]=f
    for f in cl:
        t=sin_com(T[f]);im=re.search(r'\b(?:class|record|enum)\s+\w+[^{]*?\bimplements\s+([^{]+)\{',t);im=set(re.findall(r'\w+',im[1])) if im else set()
        pal=set(re.findall(r'\b[A-Z]\w*',t));ds={}
        for q in re.findall(r'^import\s+(?:static\s+)?([\w.]+(?:\.\*)?)\s*;',t,re.M):
            p=q.split('.')
            for n in range(len(p),0,-1):
                if '.'.join(p[:n]) in fq: ds[fq['.'.join(p[:n])]]=p[n-1];break
        for n in pal:
            if paq[f]+'.'+n in fq: ds[fq[paq[f]+'.'+n]]=n
        for d,n in ds.items():
            if d==f: continue
            if n in im: une(pieza[f],pieza[d],'implementa','inverso')
            else: une(pieza[f],pieza[d],'usa','no' if info[pieza[d]]['tipo'] in('dto','model','entity') else 'directo')
        if info[pieza[f]]['tipo']=='dao':
            for x in re.findall(r'\b(?:FROM|INTO|UPDATE|JOIN)\s+[`"]?(\w+)',t):
                if x.lower() in crea: une(pieza[f],pieza[crea[x.lower()]],'datos','directo',x.lower())
        mb=re.search(r'@RequestMapping\(\s*(?:(?:value|path)\s*=\s*)?"([^"]*)"',t)
        for v,p in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\b(?:\(\s*(?:(?:value|path)\s*=\s*)?(?:"([^"]*)")?)?',t): at.append((pieza[f],v.upper()+' '+(mb[1] if mb else '')+re.sub(r'\{[^}]*\}','{}',p)))
    dq={};
    for i,u in at: dq.setdefault(u,i)
    sin=[x for x in ll if x[1] not in dq]
    for i,u in ll:
        if u in dq: une(i,dq[u],'http','directo',u)
    return rel,fl,sin,ll,at
r1,f1,sin,ll,at=relac(T1);r0,*_=relac(T0)
print(len(r1),len(r0),collections.Counter(k[2] for k in r1),collections.Counter(f1.values()),'sin',sin,len(ll),len(at))
S=lambda r,inv:{((b,a) if inv and c=='implementa' else (a,b))+({'tabla':'datos'}.get(c,c),) for a,b,c in r}
N=lambda i:i[:-5]+i.split('/')[-2]+'.routes' if i.endswith('/rutas') else i
V={(N(a),N(b),{'tabla':'datos'}.get(c,c)) for a,b,c,_ in D['rel']};M=S(r1,True)
print('faltan',V-M);print('sobran',M-V)
print('solo antes',set(r0)-set(r1))
print('http',sum(len(v) for k,v in r1.items() if k[2]=='http'))
print('a dialogos tipo',[k for k in f1 if f1[k]=='no' and k[0].startswith('front')][:60])
print(time.time()-t0)
print('======')
base1=lambda s:''.join(unicodedata.normalize('NFD',c)[0] for c in s)
def nombres(i,j):
    def propio(i):
        for s in reversed(i.split('/')):
            for w in ent:
                if re.search('|'.join(map(re.escape,sorted(formas(w)|formas(ent[w]),key=len,reverse=True))),base1(s)): return w
    def gr(i):
        w=propio(i);S=formas(w);P=formas(ent[w]);pt=re.compile('|'.join(map(re.escape,sorted(S|P,key=lambda s:(-len(s),s)))));a=set();b=set()
        for f in info[i]['ficheros']:
            for t in(f,T1[f]):
                for x in pt.finditer(base1(t)): (a if x[0] in S else b).add(t[x.start():x.end()])
        return sorted(a),sorted(b)
    x,y=gr(i),gr(j);return [dict(mio=x[k],suyo=y[k]) for k in(0,1) if x[k] or y[k]]
for a in('front/features/territorio/municipio/municipio-tabla','front/api/comunidad-autonoma'): print(a,info[a]['receta'],nombres(a,info[a]['receta'][1]))
sin=[i for i,o in info.items() if o.get('receta') and not any(re.search('|'.join(tf),base1(s)) for s in i.split('/'))];print('receta sin nombre',sin)
# vistas de pantalla
ady=collections.defaultdict(list)
for a,b,c in r1: ady[a].append((b,c))
def llega(ks):
    v=set(ks);q=list(ks)
    while q:
        for b,c in ady[q.pop()]:
            if c!='abre' and b not in v:
                v.add(b)
                if c!='http': q.append(b)
    return v
for v in D['vistas']:
    if v['g']=='Pantallas':
        m_=llega([N(x) for x in v['raiz']])|{N(z[4]) for z in v['cap']['z']};print(v['n'],len(v['ver']),m_^{N(x) for x in v['ver']})
print('#####');rel0,fl0,*_=relac(T0)
print('misma clase con otro flujo o detalle',[(k,fl0[k],f1[k],rel0[k],r1[k]) for k in rel0 if fl0[k]!=f1[k] or sorted(rel0[k])!=sorted(r1[k])])
print([ (o['id'],o['nombre']) for o in info.values() if '/' in o['nombre']])
par=[k for k in r1 if k[2]=='http'];print(par)
