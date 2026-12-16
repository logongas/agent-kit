# Qué tiene que tener un proyecto para usar la fábrica

Esto es para el repositorio del proyecto, no para el Brain: la fábrica no lo copia a la VM. El
proyecto no sabe nada de la fábrica; solo necesita **un skill obligatorio, `do-software-factory-build`**, y,
si quiere, una plantilla de issue.

## El skill `do-software-factory-build` (obligatorio)

Va en `.claude/skills/do-software-factory-build/` del repositorio, con dos ficheros:

- `SKILL.md`: cuándo y cómo se usa, con un parámetro de **acción**.
- `proyecto.sh`: el script que hace el trabajo.

El nombre es genérico a propósito: no es de la fábrica, y lo pueden usar otros agentes o la propia
persona.

En [`do-software-factory-build/`](do-software-factory-build/) hay un ejemplo completo para un proyecto Java + Angular (servidor
Spring Boot con Maven en `servidor/` y cliente Angular en `cliente/`). Se copia a
`.claude/skills/do-software-factory-build/` del proyecto y se cambian las órdenes por las suyas.

### La interfaz

```
sh .claude/skills/do-software-factory-build/proyecto.sh <accion> [args]
```

- Se lanza desde la raíz del repositorio.
- Sale con **0 si va bien**; cualquier otro código es que ha fallado.
- Su salida (stdout y stderr) es lo que se ve si falla: tiene que decir por qué.

| Acción | Qué hace |
| --- | --- |
| `compilar` | Compila la aplicación, sin tests |
| `test [filtro]` | Compila y pasa los tests unitarios y de API. Con `filtro`, solo los que casan (por ejemplo, una clase). Qué admite como filtro lo dice el `SKILL.md` del proyecto |
| `verificar` | **Todas** las pruebas desde un clon limpio (unitarios, API y e2e cuando los haya). Es la red de seguridad |

Corre en una VM de [agent-sandbox](../../../../docs/AGENT-SANDBOX.md), con lo que trae su plantilla, que es
la misma para cualquier Brain ([`Dockerfile`](../../../../agent-sandbox/lib/template/Dockerfile)):
entre otras cosas, Java 21, Maven, Node LTS, Angular CLI, Google Chrome (`CHROME_BIN`), Python, Go y
jq. El ejemplo usa el wrapper `./mvnw` y `npx`, que cogen las versiones del proyecto.

**Java:** el de por defecto (`java`, `javac` y `JAVA_HOME`) es el 21. El 25 también está instalado, en
`/usr/lib/jvm/java-25-openjdk-amd64`: un proyecto que compile para Java 25 tiene que apuntar ahí
`JAVA_HOME` en su `proyecto.sh`.

La VM tiene toda la red de internet, GitHub incluido, pero no la red local ni los puertos de tu
ordenador. No tiene token ni credenciales de GitHub.

### Quién lo usa

- **Los agentes de la fábrica** compilan y prueban con `compilar` y `test`, siempre a través de
  este script.
- **El Engine** lanza la **red de seguridad** sobre una copia limpia, en una VM nueva y sin agente, como:

  ```
  sh .claude/skills/do-software-factory-build/proyecto.sh verificar
  ```

  Con `sh` delante, así que no depende del bit de ejecución, y con el tiempo máximo de
  `verificar_timeout_s` del `brain.json` del Brain (3600 s en `java-angular`). Se lanza cuando la
  fábrica da un issue por terminado y otra vez al cerrarlo, antes de subir la fusión. Su salida se
  guarda en `<carpeta_trabajo>/issues/<N>/verificar.log` y, si falla, el comentario
  `### Verificación` del issue lleva sus últimas líneas.

### Nadie más que la persona lo cambia

**Ningún agente puede cambiar `.claude/skills/do-software-factory-build/`**: si pudiera, desactivaría la red de
seguridad (por ejemplo, con un `verificar` que sale con 0 sin probar nada). Si los commits de una
sesión tocan esa carpeta, el Engine los descarta todos y la vuelta cuenta como fallida.

Lo cambia solo la persona, con un commit suyo en la rama de desarrollo o en la rama `issue_N_slug` de un
issue. Lo que llega a esa rama al traer la rama de desarrollo se acepta tal cual.

### Si falta

El Engine mira `.claude/skills/do-software-factory-build/SKILL.md` y `.claude/skills/do-software-factory-build/proyecto.sh` en
`origin/<rama de desarrollo>` al arrancar y en cada vuelta, antes de coger un issue. Si falta alguno,
**no coge ningún issue**, lo dice en su log y espera (cada `espera_min` minutos); el proceso no
termina. Se arregla subiendo el skill a la rama de desarrollo, sin relanzar el Engine. Con
`--run-once`, en vez de esperar, sale con 1.

## La plantilla de issue (opcional)

[`ISSUE_TEMPLATE/fabrica.yml`](ISSUE_TEMPLATE/fabrica.yml) es una plantilla de issue de GitHub,
«Trabajo para la fábrica»: pide la descripción y tiene una casilla por plan. Se copia a
`.github/ISSUE_TEMPLATE/fabrica.yml` del proyecto. GitHub solo la ofrece si está en la rama por
defecto del repositorio.

Es **opcional**: es de GitHub, no de la fábrica. Lo que leen los agentes de la fábrica es la
sección `Planes` del cuerpo del issue, con los planes que necesita (`prd.md`, `spec.md`, `diseno.md`, `tareas.md`). La
plantilla la escribe así, y solo cuentan los planes marcados:

```markdown
### Planes

- [ ] prd.md
- [x] spec.md
- [ ] diseno.md
- [x] tareas.md
```

Sin la plantilla se sigue aceptando el formato antiguo: un título `## Planes` y una lista sin
casillas, donde cuentan todos:

```markdown
## Planes

- spec.md
- tareas.md
```

Un issue sin sección `Planes`, o sin ningún plan marcado, no tiene lista de planes: la fábrica lo
pasa a Humano para preguntar cuáles necesita.
