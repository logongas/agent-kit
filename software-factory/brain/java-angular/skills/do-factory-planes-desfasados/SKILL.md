---
name: do-factory-planes-desfasados
description: Dice qué planes de la carpeta de un issue de la fábrica están desfasados - los que tienen un revisado-contra distinto del último commit de su source - con un script, sin leer los planes. Lo usan do-factory-siguiente-fase y do-factory-fase-planeando para saber si hay que repasar algún plan.
argument-hint: "<carpeta-del-issue>"
---

# Planes desfasados

Un plan está **desfasado** si su source ha cambiado después de que se escribiera o se repasara: su
`revisado-contra` no es el último commit del source (`git log -1 -- <carpeta>/<source>`). La cabecera
de los planes está en `formatos.md` de `do-factory-comun`, «Los planes».

## Cómo se lanza

Desde la raíz del proyecto, con la carpeta del issue (`carpeta_issue` de la entrada):

```
bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>
```

Siempre con `bash` delante, aunque el script sea ejecutable.

## Qué sale

Una línea por plan con `sources` y, al final, cuántos están desfasados:

```
desfasado   diseno.md (source spec.md: revisado-contra 6dfb88d, último commit 24dbd85)
al día      tareas.md (source diseno.md)
desfasados: 1
```

- Un plan sin `revisado-contra`, o cuyo source no tiene ningún commit, sale desfasado con el motivo.
- Los ficheros que no son planes (los que no llevan `type: plan` en la cabecera) y los planes sin
  `sources` (el primero de la lista) no salen.
- Sale con 0 aunque haya desfasados; con 2 si falta la carpeta o el argumento.
