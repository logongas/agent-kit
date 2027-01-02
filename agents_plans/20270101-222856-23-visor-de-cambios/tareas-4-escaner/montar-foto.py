# Monta el repositorio de la foto de la rama 23 con los textos que lleva el prototipo: lo de antes en un commit y lo de
# ahora sin commitear. Deja <carpeta>/repo, <carpeta>/config.json y <carpeta>/D.json. Ver prueba-escaner.py.
import json,os,subprocess,sys
h=open(sys.argv[1],encoding='utf-8').read();C=sys.argv[2];os.makedirs(C,exist_ok=True)
D,_=json.JSONDecoder().raw_decode(h[h.index('const D=')+8:]);json.dump(D,open(C+'/D.json','w'))
open(C+'/config.json','w').write('''{"raices":[
{"nodo":"front","ruta":"banco/front/src/app","adaptador":"angular","agrupar":["features","shared"],"omitir":["paginas","dialogos","componentes","layout"],"nombres":{".":"app"},"urls":{"apiUrl":"/api"}},
{"nodo":"back","ruta":"banco/back/src/main/java/com/fpmislata/banco","adaptador":"spring","tests":"banco/back/src/test/java/com/fpmislata/banco","omitir":["internal"]},
{"nodo":"back","ruta":"banco/back/src/main/resources","adaptador":"spring","omitir":["migration"]}]}
''')
R=C+'/repo';ult=lambda l:''.join(l[i] for i in range(2,len(l),3))
os.makedirs(R);g=lambda*a:subprocess.run(['git','-C',R,'-c','user.name=x','-c','user.email=x@x','-c','core.autocrlf=false',*a],check=True,capture_output=True)
g('init','-q','-b','master')
def pon(f,ls):
    p=f'{R}/{f}';os.makedirs(os.path.dirname(p),exist_ok=True);open(p,'w',encoding='utf-8',newline='').write('\n'.join(ult(l) for l in ls)+'\n')
F=D['src']['f']
for f,v in F.items():
    if v.get('h') is not None: pon(f,v['a'] if v['h']==1 else v['h'])
g('add','-A');g('commit','-qm','antes')
for f,v in F.items():
    if v.get('a') is None: os.remove(f'{R}/{f}')
    elif v.get('h')!=1: pon(f,v['a'])
print(subprocess.run(['git','-C',R,'status','--porcelain','-uall'],capture_output=True,text=True).stdout.count('\n'))
