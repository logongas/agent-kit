---
description: agents.config.json guarda en la clave "logongas/agent-kit" los grupos y aplicaciones del proyecto; el instalador los propone marcados, los instala sin preguntar si no hay terminal y los actualiza.
---

# Fase 2 · Grupos y aplicaciones en agents.config.json

Al acabar, el `agents.config.json` de un proyecto lleva sus grupos y aplicaciones:

```json
{
    "repositorio": "github",
    "ramaPrincipalDesarrollo": "develop",
    "wiki": "agents_wiki",
    "planes": "agents_plans",
    "logongas/agent-kit": {
        "grupos": ["java", "angular"],
        "aplicaciones": ["human-markdown"]
    }
}
```

Al clonar el proyecto en otra máquina, `agent-kit-install.sh` los vuelve a instalar.

- [✅] **Leer y escribir la clave en `bin/agent-kit-install.py`.**
  - Una función lee el config y devuelve `grupos` y `aplicaciones` (listas vacías si falta la clave
    o la lista).
  - Si el JSON no es válido, avisa y para sin tocar nada.
  - Otra función guarda las dos listas en `"logongas/agent-kit"`:
    - conserva el resto de claves y su orden; la clave nueva va al final;
    - `indent=4`, `ensure_ascii=False`, `\n` final;
    - solo escribe si algo cambia.
  - Las listas se guardan ordenadas y sin repetidos.
  - Las claves de la raíz siguen en una línea cada una: las leen con `sed`
    `human-markdown/bin/pre-commit` y `software-factory/bin/software-factory`.
  - **Hecho cuando:** los tests de la última tarea lo cubren.
- [✅] **Grupos desde el config.**
  - **Interactivo sin `--grupos`:** el menú propone marcados los grupos del config (no los enlazados).
    Un grupo del config que ya no existe en el kit se avisa y se quita.
  - **`--grupos`:** manda sobre el config.
  - **Sin terminal y sin `--grupos`:** se instalan exactamente los del config.
  - **Sin config, sin terminal y sin `--grupos`:** no se toca lo enlazado del proyecto y se avisa
    «sin agents.config.json no se sabe qué grupos lleva el proyecto».
    - Es una duda pendiente de `tareas.md`. Antes de hacer esta tarea, preguntar al usuario si se
      confirma o si se quitan los enlaces.
  - **Cuando el config existe o se acaba de crear:** al terminar se guardan los grupos elegidos en
    `"logongas/agent-kit".grupos`.
  - **Orden:** la creación del config (las cuatro preguntas) va antes que el menú. Así un proyecto
    nuevo guarda los grupos en la misma ejecución.
  - **Con `--no-config` y sin config:** no se guarda nada.
  - **Hecho cuando:** los tests lo cubren.
- [✅] **Aplicaciones desde el config.**
  - **En modo proyecto**, las aplicaciones que se instalan son las del config, más las de `--con-*`,
    más las ya instaladas en la máquina (fase 1).
  - **Se guardan en `"logongas/agent-kit".aplicaciones`:** las del config más las de `--con-*`. Las
    que solo estaban instaladas en la máquina no se añaden.
  - No hay forma de quitarlas desde el instalador: se edita el JSON.
  - **Si la Software Factory está pedida (config o `--con-factory`) y la máquina no la admite**
    (Windows, o Linux que no es x86_64): se avisa, no se instala y se quita del config.
  - **Con `--solo-global`** no se lee ni se escribe ningún config: solo cuentan `--con-*` y las ya
    instaladas.
  - **Hecho cuando:** los tests lo cubren.
- [✅] **Ampliar `bin/test_agent_kit_install.py`.** Casos:
  - proyecto con la clave → el menú sale con esos grupos marcados;
  - sin terminal instala los del config y quita los demás enlaces del kit;
  - `--grupos` sobrescribe el config;
  - config sin la clave y grupos enlazados → menú desmarcado;
  - sin config, sin terminal y sin `--grupos` → no toca nada;
  - proyecto nuevo → el config creado lleva la clave;
  - `--con-human-markdown` lo añade a `aplicaciones` y lo instala;
  - una aplicación del config se instala sin `--con-*`;
  - `software-factory` en una máquina no admitida (simulando `platform.machine()`/`os.name`) se quita;
  - el resto del JSON (claves, orden, tildes) queda igual;
  - un JSON inválido para sin tocar nada;
  - sin cambios, el fichero no se reescribe (misma fecha de modificación).
  - **Hecho cuando:** `python3 -m unittest bin/test_agent_kit_install.py` pasa.
- [✅] **Documentar** en `AGENTS.md`:
  - sección «`agents.config.json`»: la clave `"logongas/agent-kit"` con `grupos` y `aplicaciones`,
    para qué sirve (otra máquina), cómo se rellena (menú, `--grupos`, `--con-*`) y que las
    aplicaciones se quitan a mano;
  - «Uso»: cada vez que se lanza, los grupos salen marcados según el config; sin terminal, instala lo
    del config;
  - el mismo resumen en `README.md`.
  - **Hecho cuando:** `AGENTS.md` y `README.md` lo dicen y el ejemplo de JSON de `AGENTS.md` lleva
    la clave.
- [✅] **Comprobar que todo funciona:**
  - `python3 -m unittest bin/test_agent_kit_install.py` y
    `python3 -m unittest skills/global/do-plan/test_planes.py` pasan;
  - en el propio kit, `python3 skills/global/do-plan/planes.py carpetas` sigue dando
    `agents_plans	agents_wiki`;
  - en un proyecto temporal con git:
    1. `agent-kit-install.sh --grupos java --con-human-markdown` deja la clave con
       `["java"]` y `["human-markdown"]`;
    2. se borran sus enlaces de `.claude/`;
    3. `agent-kit-install.sh </dev/null` (sin terminal) los vuelve a crear.
