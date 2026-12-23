---
description: Fase 1 - borrar la Software Factory del kit, de la wiki y de GitHub, y limpiar lo seguro en cada ordenador.
---

# Fase 1 · Borrar la Software Factory

Al acabar, el kit no tiene nada de la Software Factory y todo lo demás funciona igual. El detalle de cada sitio está en [tareas/inventario.md](tareas/inventario.md).

- [ ] Comprobar que no hay cambios pendientes en agent-kit
  Lanzar `git status --short`. Solo puede haber cambios dentro de `agents_plans/`. Si hay otros (el modo `--terminal` de `agent-sandbox` o borrados en `human-markdown/lib/app`), la tarea acaba mal y dice que hay que commitearlos antes: no se commitean ni se descartan aquí. Comprobar también que existe `agent-sandbox/lib/agent_sandbox/terminal_runner.py` en git.
- [ ] Borrar la carpeta, el workflow de releases y la documentación
  Borrar `software-factory/` (también lo ignorado por git), `.github/workflows/release.yml` y `docs/SOFTWARE-FACTORY.md`. Está hecho cuando `git ls-files software-factory` no da nada.
- [ ] Quitar la fábrica del instalador y limpiar lo que dejó
  En `lib/agent-kit-install.py`, quitar `--con-factory`, `software-factory` de `APLICACIONES` y todo su código, incluidos los `import` que queden sin uso. `agent-sandbox` se instala solo con `--con-agent-sandbox` o si ya está instalada. Añadir la limpieza, también con `--solo-global`: borra `~/.local/bin/software-factory` si es un enlace al kit (aunque esté roto), y `engine` y `engine.version` de `~/.local/share/software-factory`; de lo demás de la tabla del inventario solo avisa, con la orden para quitarlo. Sin nada que limpiar no dice nada, y no llama a docker ni a systemctl si no existen. Actualizar los tests del instalador: quitar los de la fábrica, revisar los de `agent-sandbox` que entraban por ella y añadir los de la limpieza. Está hecho cuando pasa `python3 -m unittest discover -s bin/tests`.
- [ ] Quitar las menciones de docs, skills y agent-sandbox
  Las de la sección «Menciones» del inventario que no son de la wiki. En `k-just`, el contrato lo usan los agentes, la persona y la CI. No se cambia el comportamiento de nada. Está hecho cuando `git grep -niE 'software.?factory|con-factory|sf-factoria'` solo da resultados en `agents_plans/`, `agents_wiki/` y la limpieza del instalador con sus tests.
- [ ] Borrar las releases y las etiquetas de versión en GitHub
  Con `gh release list -R logongas/agent-kit`, comprobar que las que hay son `v0.1.0`, `v0.1.1`, `v0.1.2` y `v0.2.0` y que solo contienen el ejecutable de la fábrica. Borrar esas cuatro con `gh release delete <v> -R logongas/agent-kit --cleanup-tag --yes` y las etiquetas locales con `git tag -d`. Si hay alguna otra, no se toca y se dice. Lo autorizó el usuario al hacer el plan.
- [ ] Comprobar que todo funciona
  Pasar `python3 -m unittest discover -s bin/tests`, `python3 -m unittest discover -s agent-sandbox/tests` y los tests de `git-manager`, `github` y `agent-progress` según sus README. Lanzar `./agent-kit-install.sh --solo-global` y comprobar que limpia la fábrica de este ordenador, que una segunda vez no dice nada nuevo de lo borrado y que las demás órdenes siguen en `~/.local/bin`.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 1 de la sección «Documentación» del plan. No quedan enlaces a `software-factory/`.
