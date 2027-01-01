---
description: Qué protege la VM de agent-sandbox y qué no - qué ve el agente, el proyecto montado en vivo y el código que puede dejar en él, internet abierto, el solo lectura que solo impone la VM y sus huecos, los riesgos de --git rw, qué hacer si no te fías del agente, y las credenciales (secretos de sbx para Claude, OpenCode y GitHub)
---

# Qué protege la VM y qué no

La VM protege el ordenador **mientras el agente trabaja**. No protege el proyecto, ni de lo que el agente deje escrito en él.

## Lo que protege

El agente trabaja con todos los permisos, pero dentro de la VM, donde también puede usar Docker. Ni él ni sus contenedores ven:

- los ficheros del ordenador, salvo el proyecto, los skills, los agentes y el `CLAUDE.md` de la persona, y las carpetas de
  `--mount` ([los montajes](implementacion/TEMA.md)). Con `--no-user-config`, nada de la persona;
- la red local ni los puertos del ordenador, tampoco `localhost` ni `host.docker.internal`
  ([ADR-04](ADR.md#adr-04--la-red-es-todo-internet-menos-la-red-local-con-deny-por-sandbox));
- ninguna [credencial](#credenciales).

Al acabar, la VM se borra. El `.git` del proyecto va de solo lectura, pero eso es
[una barrera contra accidentes](#el-solo-lectura-dentro-de-una-carpeta-con-escritura).

## Lo que no protege

- **El proyecto está montado en vivo.** El agente puede borrar o cambiar cualquier fichero de la carpeta, y dejar código que
  luego se ejecuta en el ordenador real: hooks de `.claude/settings.json`, scripts de `package.json`, `.husky/`, `.envrc`...
  **Se revisa lo que ha cambiado antes de usarlo o commitearlo**, también lo que ignora `.gitignore`, que no sale en un
  `git status` normal ([cómo](uso.md#ver-lo-que-ha-cambiado)). Si importa, se trabaja sobre una copia, un worktree o una rama
  que se pueda tirar.
- **Internet está abierto.** El agente puede descargar lo que quiera y enviar a cualquier sitio lo que vea en el proyecto: no
  puede haber en él secretos que no se quiera que vea.
- **La carpeta de resultados**, si está dentro del proyecto, se monta de solo lectura con la misma limitación de abajo: mejor
  fuera.

## El solo lectura dentro de una carpeta con escritura

Lo que se monta de solo lectura **fuera** de toda carpeta con escritura lo impone el ordenador, y el agente no puede
escribirlo: los skills de la persona, un `--mount` de fuera del proyecto o el `.git` del repositorio principal de un worktree
sin `--git rw`.

Lo que está **dentro** de una carpeta con escritura solo lo impone la VM, y en ella el agente tiene `sudo`: puede quitar el
montaje (`sudo umount`, `sudo mount -o remount,rw`) y escribir en el ordenador real. Pasa con:

- el `.git` del proyecto sin `--git rw`;
- `hooks`, `config` y lo demás que se protege con `--git rw`;
- `--output` dentro del proyecto;
- `--mount` de una carpeta de dentro del proyecto.

Y hay huecos que no necesitan `sudo`:

| Hueco | Cuándo |
|---|---|
| Los ficheros `.git` de los submódulos en el árbol de trabajo no se protegen. El agente puede cambiarlos para que el git del ordenador use en ese submódulo otra carpeta, con sus hooks y su configuración: basta un `git status` | Siempre |
| Si el ordenador reescribe `.git/config` durante la ejecución (`git config`, `git branch -u`, un IDE), la VM puede volver a escribirlo | Con `--git rw` |
| Un `.git/commondir` nuevo no se puede proteger, y con él git leería los hooks y la configuración de otra carpeta | Con `--git rw` |

Es decir: **es una barrera contra accidentes, no contra un agente que quiera saltársela**. Un hook o una configuración de git
que escriba se ejecuta después en el ordenador, y no sale en `git diff` ni en `git status`. Por qué no se refuerza, en
[ADR-21](ADR.md#adr-21--el-solo-lectura-dentro-de-una-carpeta-con-escritura-es-una-barrera-contra-accidentes-no-de-seguridad).

**Si no te fías del agente**, por ejemplo porque va a leer contenido de internet o de terceros: lánzalo sobre un clon que
puedas tirar, no te fíes después de su `.git` y no uses `--git rw` en tu repositorio ni en un worktree suyo.

## Con `--git rw`

El agente **puede cambiar la historia**, no solo hacer commits: cambiar de rama, reescribir o borrar commits de cualquier
rama, borrar ramas y stashes, o commitear lo que la persona tenía sin commitear. Se lanza sobre algo que se pueda recuperar: lo
que ya esté subido a un remoto, o un clon.

- **Los commits salen a nombre de la persona**, con su identidad de git ([de dónde sale](implementacion/TEMA.md)). Si falta, se
  avisa y el agente no puede hacer commits.
- **No puede hacer push**: la VM no tiene credenciales.
- **Para saber si se ha reescrito la historia**, el commit inicial (`git_commit` de `result.json`) tiene que ser antecesor del
  final (`git_commit_end`): `git merge-base --is-ancestor <inicial> <final>`.

Qué se monta, y por qué falla en la VM lo que escribe la configuración, en
[ADR-17](ADR.md#adr-17----git-rw-deja-que-el-agente-haga-commits-con-los-hooks-y-la-configuración-de-git-protegidos).

## Credenciales

Ninguna clave entra en la VM. Son **secretos de sbx**, que su proxy pone en las peticiones. Se ven con `sbx secret ls` y se
cambian con `sbx secret set <servicio>`.

- **Claude**: el secreto `anthropic`, que deja el login de `setup`. Caduca ([renovarlo](uso.md#renovar-el-login-de-claude)).
  También vale una clave de API: `sbx secret set anthropic`.
- **OpenCode**: los modelos gratis `opencode/*` no necesitan nada. Los de otros proveedores (openai, google, openrouter,
  groq...), `sbx secret set <proveedor>`; sin su secreto no se pueden usar.
- **GitHub**: el agente no tiene `GH_TOKEN`. Si sbx tiene el secreto global `github`, su proxy lo pondría en las peticiones de
  todas las VM, así que `run` y `exec` se niegan a lanzar (`infra_error`) hasta que se quite con
  `sbx secret rm github --force`.
