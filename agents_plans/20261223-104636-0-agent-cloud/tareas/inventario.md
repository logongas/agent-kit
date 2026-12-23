---
description: Todo lo que toca la Software Factory fuera de su carpeta y lo que deja en cada ordenador, con ficheros y líneas.
---

# Inventario de la Software Factory

Las líneas son de antes de aplicar el plan: se mueven con los cambios, así que se buscan por el nombre. No cuentan como menciones las de «factory» en los skills de Angular, Nest y Java ni en `human-markdown`.

## Se borra entero

- `software-factory/` (327 ficheros en git, y el binario ignorado `software-factory/software-factory`).
- `.github/workflows/release.yml`: solo publica el ejecutable de la fábrica.
- `docs/SOFTWARE-FACTORY.md`.
- `agents_wiki/software-factory/` (58 ficheros).

## Instalador, `lib/agent-kit-install.py`

- Cabecera: 27-36 y 43. `RELEASES`: 74. `APLICACIONES`: 76.
- `ultima_version`, `descargar_engine`, avisos, `factory_admitida` e `instalar_software_factory`: 490-590. `import tarfile`, si queda sin uso.
- `resolver_aplicaciones`: 715-769. `instalar_aplicaciones`: 773-774. Opción `--con-factory`: 1647-1652.
- Un config con `"software-factory"` ya se limpia solo, con aviso (728-731).

Tests, `bin/tests/test_agent_kit_install.py`: 110, 705-720, 838, 889-982, 1127, 1159-1205, 1312, 1444, 2032 y 2409-2445. Los casos de `agent-sandbox` que entraban por la fábrica (918-924 y otros) se revisan, no se borran sin más.

## Menciones

- `README.md`: 250. `AGENTS.md`: 20, 29, 39, 41, 59, 80, 93, 142 y 146-148.
- `docs/INSTALACION.md`: 29, 30, 37, 70, 76, 129, 133, 152 y 169. `docs/AGENT-SANDBOX.md`: 34. `github/README.md`: 13.
- `agent-sandbox/lib/agent_sandbox/`: `listing.py:17`, `questions.py:19`, `setup.py:273` (lo ve el usuario), `template.py:3` y `vm.py:64`. `agent-sandbox/lib/template/Dockerfile:30`. Los nombres `sf-factoria-1` de `test_listing.py:247` y `test_setup.py:530`.
- `skills/global/k-just/SKILL.md:9-10`, `skills/global/k-test-bombadil/references/receta.md:49` y `skills/global/k-test-e2e/references/app.md:18`.
- `agents_wiki/index.md`: 6-7, 15-83, 140, 146 y 154.
- `agents_wiki/agent-sandbox/`: `ADR.md` (ADR-01, ADR-23, 105, 139, 289-333, 416, 453 y 484), `implementacion/instalador.md` e `implementacion/TEMA.md`.
- `agents_wiki/git-manager/`: `ADR.md` (11 y 82) y `arquitectura.md` (10-11 y 33-34). `agents_wiki/github/`: `ADR.md` (42-49) y `arquitectura.md` (8). `agents_wiki/test-e2e/ADR.md`: 23, 30 y 39.

`agents_plans/` no se toca.

## En cada ordenador

| Qué | Quién lo quita |
|---|---|
| `~/.local/bin/software-factory` (enlace al kit) | El instalador |
| `~/.local/share/software-factory/engine` y `engine.version` | El instalador |
| `~/.config/software-factory/*.json` (llevan un token de GitHub) | Solo se avisa |
| `~/.local/share/software-factory/factorias/` | Solo se avisa |
| `software-factory@.service` y `sbx-daemon.service` en `~/.config/systemd/user` | Solo se avisa (`systemctl --user disable --now`) |
| Imagen de Docker `software-factory-java-angular` | Solo se avisa (`docker image rm`) |
