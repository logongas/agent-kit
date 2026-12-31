---
description: Scripts ya probados para sacar las capturas del instalador (en docker) y de human-markdown, y los tropiezos resueltos.
---

# Las capturas: lo que se ha probado

Es un punto de partida para `bin/capturas/capturas.py`, no el script final.

## Tropiezos ya resueltos

- La imagen `ubuntu:24.04` de docker no trae `libatomic1`, y sin ella el Node que baja el instalador no arranca.
- Paquetes del contenedor: `git python3 python3-venv curl ca-certificates sudo xz-utils unzip locales libatomic1`. Usuario `ana` con sudo sin contraseña y `LANG=es_ES.UTF-8`.
- El kit se copia con `tar`, sin los `node_modules` de `human-markdown/lib/back` y `lib/front` ni `.idea` (unos 100 MB), y entra con `docker cp`.
- El `claude` simulado va en `~/.local/bin/claude`. Al contestar `auth status` tiene que escribir `{"loggedIn": false}` con las comillas, o no sale la pregunta de la sesión de Claude: en la prueba no salió. Como `~/.local/bin` ya existe, «Abre una terminal nueva» tampoco sale; para verla, ponerlo en otra carpeta del `PATH`.
- El proyecto de prueba necesita un `origin` con `github` en la URL y `refs/remotes/origin/HEAD`, para que proponga `github` y `main`. No hace falta red para eso.
- Se contesta «no» a la sesión de GitHub. La instalación tarda unos 20 segundos por ejecución.
- Las rutas de human-markdown no llevan `#`: `/progreso`, `/requisitos`, `/diagramas-entidades`, `/pantallas`, `/casos`, `/pendiente`.
- Playwright sale del paquete global `@playwright/cli` (`$(npm root -g)/@playwright/cli/node_modules/playwright-core`), con el Chrome del sistema.
- `start` con `--panel` comprueba el panel con `herdr`. Basta uno simulado en el `PATH` que escriba siempre:
  `{"id":"x","result":{"agent":{"agent":"claude","agent_status":"idle","pane_id":"w1:p1","cwd":"/home/ana/proyectos/reservas-api/main"}}}`
- El SVG de Rich convertido con Chrome deja márgenes blancos arriba y abajo: hay que ajustar la ventana a su `viewBox`.

## Grabar el instalador en una terminal

Respuestas usadas: en `$HOME`, `s n s n`; en el proyecto, cinco Intro, `1 2`, Intro, `n n s n`.

```python
import os,pty,select,sys,time,re,struct,fcntl,termios
# graba.py salida limite carpeta orden respuestas...
out,lim,cwd,cmd,*resp=sys.argv[1:]
pid,fd=pty.fork()
if pid==0:
    os.execvp("docker",["docker","exec","-it","-u","ana","-w",cwd,"-e","LANG=es_ES.UTF-8","-e","TERM=xterm-256color","kit-capturas","bash","-lc",cmd])
fcntl.ioctl(fd,termios.TIOCSWINSZ,struct.pack("HHHH",45,130,0,0))
buf=b"";ini=time.time();ult=time.time();visto=0;T=[]
while time.time()-ini<float(lim):
    r,_,_=select.select([fd],[],[],0.3)
    if r:
        try:d=os.read(fd,65536)
        except OSError:break
        if not d:break
        buf+=d;ult=time.time()
    elif time.time()-ult>0.8 and len(buf)>visto:
        cola=buf[visto:].decode("utf8","replace").split("\n")[-1]
        if re.search(r"[\]:?>] ?$",cola.rstrip("\r")) and cola.strip():
            a=resp.pop(0) if resp else ""
            T.append((round(time.time()-ini),cola.strip(),a));visto=len(buf);os.write(fd,(a+"\n").encode())
else: os.kill(pid,9);print("LIMITE")
open(out,"wb").write(buf)
for t in T:print("PREGUNTA",t)
print("segundos",round(time.time()-ini),"sin usar",resp)
```

## Pasar la salida a imagen de terminal

El SVG se convierte con `google-chrome --headless --screenshot=x.png --window-size=1400,560 file://x.svg`.

```python
import sys,re
from rich.console import Console
from rich.text import Text
src,dst,a,b=sys.argv[1:5]
t=open(src,encoding="utf8").read().replace("\r\n","\n").replace("\r","\n").split("\n")[int(a)-1:int(b)]
c=Console(record=True,width=110,file=open("/dev/null","w"))
for l in t:c.print(Text.from_ansi(l))
c.save_svg(dst,title="agent-kit-install.sh")
```

## Capturas de human-markdown

Argumentos: la URL que da `start` y la carpeta de salida.

```js
const {chromium}=require('/home/logongas/.nvm/versions/node/v24.22.1/lib/node_modules/@playwright/cli/node_modules/playwright-core');
(async()=>{const [,,url,out]=process.argv;const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
await Promise.all(['progreso','contexto','requisitos','entidades','diagramas-entidades','pantallas','casos','reglas','pendiente'].map(async v=>{
 const p=await b.newPage({viewport:{width:1280,height:800}});p.setDefaultTimeout(15000);
 await p.goto(url+v).catch(e=>console.log(v,e.message));await p.waitForTimeout(500);
 await p.waitForTimeout(2500);await p.screenshot({path:`${out}/hm-${v}.png`});
 console.log(v,p.url(),await p.title(),(await p.locator('button').allInnerTexts()).slice(0,12).join('|'));}));
const q=await b.newPage({viewport:{width:1280,height:800}});await q.goto(url+'entidades');await q.waitForTimeout(2000);await q.locator('button',{hasText:'🤖'}).last().click();await q.waitForTimeout(800);await q.locator('textarea').fill('Añade el teléfono del cliente');await q.screenshot({path:out+'/hm-robot.png'});
await b.close()})();
```
