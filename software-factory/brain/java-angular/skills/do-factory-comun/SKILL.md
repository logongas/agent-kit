---
name: do-factory-comun
description: Lo común a todos los skills do-factory-* de la fábrica - contrato.md (qué se lee al empezar, cómo se compila y se prueba, qué se puede tocar en git, cómo se termina y dónde están los esquemas de la salida) y formatos.md (la carpeta del issue, los planes, progreso.md, cambios-plan.md, dudas.md, notas.md, los commits de la vuelta, los campos del informe, la entrada y las rondas). Leerlo siempre que un skill do-factory-* remita a contrato.md o a formatos.md.
---

# Lo común de los skills de la fábrica

Los skills `do-factory-*` los lanza la fábrica dentro de un sandbox, uno por sesión y sin nadie
delante. Lo que comparten está en dos ficheros de esta carpeta
(`~/.claude/skills/do-factory-comun/`):

| Fichero | Qué dice | Cuándo se lee |
| --- | --- | --- |
| [contrato.md](contrato.md) | Cómo se lanza un skill, qué se lee al empezar, cómo se compila y se prueba, qué se puede tocar en git, cómo se termina (commits y salida estructurada, sin push) y qué esquema tiene la salida de cada tipo de agente | Siempre, al empezar |
| [formatos.md](formatos.md) | Los formatos de todo lo que se lee y se escribe: la entrada, la carpeta del issue, los planes, `progreso.md`, `cambios-plan.md`, `dudas.md`, `notas.md`, los commits, los campos del informe y las rondas | Al empezar, y antes de escribir cualquiera de esos ficheros |

Cada `SKILL.md` de la fábrica cuenta solo lo propio de su agente y remite a estos dos para lo demás.
