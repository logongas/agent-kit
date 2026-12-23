---
description: Fase 5 - elegir en cada petición el agente (Claude u OpenCode) y el modelo, con la clave de OpenCode en su propio secreto.
---

# Fase 5 · OpenCode, agente y modelo

Al acabar, el issue dice qué agente y qué modelo se usan. El diseño está en [tareas/agent-cloud.md](tareas/agent-cloud.md).

- [ ] Leer el agente y el modelo de la petición
  Añadir `Agente` y `Modelo` al formulario de la plantilla, con el orden del diseño, y leerlos en `leer-peticion.sh`. Agente vacío o ausente: `claude`. Modelo vacío o `_No response_`: `sonnet` con Claude y rechazo con OpenCode, con un motivo que diga que hay que escribirlo como `proveedor/modelo`. Validar el agente con una lista cerrada y el modelo con un patrón estricto que no admita que empiece por `-`. Los motivos no repiten nada de la petición. Tests de `leer-peticion.sh`: cada caso, y un prompt con líneas `### Modelo` y `### Rama` dentro.
- [ ] Lanzar OpenCode
  En `ejecutar-agente.sh`, según el agente: Claude como ahora, con el modelo pedido; OpenCode con `opencode run --standalone --auto --format json --model <m>` y el prompt por la entrada estándar. Instalar solo el agente pedido (OpenCode, con el instalador del Contexto del plan). Las instrucciones fijas son las mismas: en OpenCode, que no tiene `--append-system-prompt`, van en un fichero fuera del proyecto que se carga con `instructions` de `OPENCODE_CONFIG_CONTENT`; comprobar en local que las recibe. Cada agente recibe solo su clave. La salida va a ficheros, nunca al log.
- [ ] Saber si OpenCode ha acabado bien y cuánto ha gastado
  `resultado-agente.sh` y `extraer-gasto.sh`, también con los JSON por línea de OpenCode. Probar en local, con otro `HOME` y en una carpeta temporal, qué deja cuando falla (modelo que no existe, clave mala) y si salen los pasos de los subagentes. Si no salen, sumar el gasto de sus sesiones; si no se puede, el comentario dice que falta. El artefacto solo lleva números y nombres de modelos: ampliar el patrón a `proveedor/modelo`. Tests con ejemplos reales recortados y sin texto de la conversación.
- [ ] Pasar el agente, el modelo y los secretos por los workflows
  En los dos workflows del kit y en el de la plantilla. Falta la clave de Claude y se pide Claude: se rechaza en `permiso`, con el motivo en el issue y sin enseñar nada del secreto. `comentario-gasto.sh` y el progreso dicen qué agente y qué modelo han trabajado.
- [ ] Comprobar que todo funciona
  Todos los tests de `agent-cloud/tests`, `shellcheck` y `actionlint`. En una carpeta temporal, lanzar `ejecutar-agente.sh`, `resultado-agente.sh` y `extraer-gasto.sh` seguidos con OpenCode, un modelo gratis y un encargo pequeño.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 5 de la sección «Documentación» del plan.
