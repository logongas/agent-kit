---
name: do-factory-decidir
model: opus
description: Resuelve una duda de la fábrica sin preguntar a nadie, con el patrón Razonador-Refutador-Juez. Modo diseño para elegir entre opciones y modo causa para encontrar por qué falla algo. Lo usan los skills do-factory-* cuando no saben qué hacer; si no se puede decidir, devuelve A HUMANO con lo descartado y lo abierto.
argument-hint: "<diseño|causa> <la duda, con su contexto>"
---

# /do-factory-decidir <diseño|causa> <duda>

Los skills de la fábrica corren sin nadie delante y no preguntan nunca. Cuando tienen una duda, la resuelve este skill. Quien lo llama le pasa el **modo**, la **duda** y el **contexto**: la carpeta del issue, qué se está haciendo, qué se ha visto y, en un diseño, los requisitos que tiene que cumplir la respuesta.

Patrón: https://logongas.es/doku.php?id=cursos:sdd:13-patrones-agenticos#razonador-refutador-juez

## Antes de nada: ¿es de la persona?

Si la respuesta **exige cambiar `prd.md`**, no se decide: es de la persona. Se devuelve `A HUMANO`.

## Paso 0: el juez clasificador

El patrón completo lanza siete subagentes o más. Casi siempre sobra. Antes, un **juez clasificador** mira la duda y decide si lo ve claro:

1. Escribe la duda, las opciones (dos o tres) o, en modo causa, los hechos, y los **requisitos** que tiene que cumplir la respuesta. Los requisitos salen del issue, los planes, la wiki y el código: cita de dónde sale cada uno y no añadas ninguno que no esté escrito.
2. Lanza el clasificador: `Agent` con `model: "sonnet"` y este encargo, con todo el contexto:

   «Eres el juez clasificador. No modifiques ningún fichero; puedes leer el repositorio. Contexto: … Duda: … Opciones (o hechos): … Requisitos: … Decide si la respuesta está **clara**: una sola opción (o causa) cumple los requisitos y se ve sin tener que probar nada, o la intención del issue la deja escrita. Si dudas entre dos, **no** está clara. Responde solo con uno de estos dos formatos:

   ```
   CLARA
   DECISIÓN: <la opción o la causa, en una línea>
   Motivo: <por qué, citando el issue, la wiki o el código>
   Descartado: <cada opción descartada y por qué>
   ```

   ```
   NO CLARA
   Motivo: <qué falta para decidir: qué hay que probar o entre qué opciones se duda>
   ```»

3. **Si devuelve `CLARA`**, esa es la respuesta: se devuelve tal cual (sin la línea `CLARA`), con el formato de «Qué devuelves». No se lanza nada más.
4. **Si devuelve `NO CLARA`**, se sigue con el patrón de su modo (diseño o causa), con los mismos requisitos.

## Reglas para los subagentes

- Todos los `Agent` llevan **siempre** `model`. **Nunca** se lanza un subagente sin él, porque heredaría el modelo principal, que es el más caro.
- **El clasificador, los razonadores, los refutadores y el auditor**: `model: "sonnet"`. **El juez**: `model: "opus"`.
- Cada subagente es nuevo y no ve esta conversación: su encargo lleva el contexto entero (la carpeta del issue, los ficheros que tiene que leer, la duda, los requisitos).
- **Refutador**: puede leer código y lanzar tests, pero no propone soluciones ni escribe código. Devuelve cada cosa que no se sostiene con la prueba que la tumba, o `SE SOSTIENE` y por qué, con sus propias pruebas.
- **Juez**: no propone otra opción ni escribe código de la aplicación. Decide por las pruebas, no por cuántas hay: un solo hecho comprobado que contradice una hipótesis la tumba.
- Las opciones independientes se lanzan a la vez, en un solo mensaje con varias llamadas a `Agent`.

## Modo diseño: elegir entre opciones

1. **Opciones.** Las del paso 0, con sus mismos **requisitos**, fijados antes de ver ninguna propuesta.
2. **Razonadores.** Un subagente por opción: «Defiende esta opción: cómo se implementa aquí, qué cuesta y qué pasa en los casos difíciles. Este es el contexto: … No reconozcas las ventajas de las otras: tu trabajo es la mejor versión de esta.»
3. **Refutadores.** Un subagente nuevo por propuesta, **sin ver las demás**: «Aquí tienes una propuesta y los requisitos que tiene que cumplir. Tu único trabajo es encontrar el requisito que no cumple, con el escenario concreto. "La otra es mejor" no vale. Si cumple todos, dilo y por qué.»
4. **Según cuántas sobrevivan:**
   - **Una**: es esa.
   - **Varias**: el juez elige entre ellas con estos criterios, en este orden: **la más fácil de deshacer** y **la más simple**.
   - **Ninguna**: lo que han encontrado los refutadores pasa a ser un hecho; revisa los requisitos y busca opciones nuevas (vuelta siguiente).
5. Si un razonador no acepta una refutación, el juez comprueba si la prueba se sostiene; si se sostiene, la opción cae.

## Modo causa: por qué falla algo

1. **Razonamiento**, tres listas:
   - **Hechos**: solo lo comprobado (errores, trazas, qué tests fallan y cuáles no, qué dice el código).
   - **Deducciones**: un paso por línea, diciendo de qué hecho sale.
   - **Plan**: qué se cambiaría y qué se espera que pase después.
2. **Auditor.** Lanza un subagente refutador: «Eres un auditor de lógica. Contexto: … Razonamiento: … Comprueba solo esto: 1) ¿se da algo por cierto sin haberlo comprobado?, 2) ¿hay algún paso que no se deduce del anterior?, 3) ¿hay otra causa que explique los mismos hechos? Puedes leer código y lanzar tests, sin modificar nada. No propongas soluciones. Devuelve cada paso que no se sostiene con la prueba que lo tumba, o `SE SOSTIENE` y por qué.»
3. **Decisión:**
   - Si la refutación se sostiene, sus pruebas pasan a Hechos y se vuelve al paso 1 con otra explicación.
   - Si no la aceptas, o el auditor la da por buena **por otro motivo** (eso son dos causas, no un acuerdo), lanza el juez: «Contexto: … Dos argumentos con sus pruebas: … Si discuten una refutación, comprueba si la prueba se sostiene. Si proponen dos causas que encajan con los hechos, busca la prueba que da resultados distintos según sea una u otra y lánzala; puedes escribir un test temporal para eso, pero bórralo después. Devuelve la causa que queda en pie y la prueba que lo decide.»
   - Si el auditor la da por buena por tus mismos motivos, es esa.

## Tres vueltas como máximo

Una vuelta es pasar una vez por los pasos de su modo (el paso 0 solo se hace una vez, al principio). Si a la tercera no queda ninguna opción o causa en pie, se para.

## Qué devuelves

Si se ha decidido:

```
DECISIÓN: <la opción o la causa, en una línea>
Motivo: <por qué, con las pruebas que lo deciden>
Descartado: <cada opción o causa tumbada, con la prueba que la tumbó>
```

Si no:

```
A HUMANO: <la duda en una línea>
Opciones:
- <la recomendada, en una línea> (recomendada)
- <otra opción razonable que sigue en pie, en una línea>
Respuesta recomendada: <cuál y por qué, si hay alguna que se sostenga más>
Descartado: <cada opción o causa tumbada, con su prueba>
Abierto: <lo que no se ha podido decidir y por qué hace falta la persona>
```

`Opciones` son las que has considerado y siguen en pie, dos o tres, cada una en una línea que se entienda sola: la persona elegirá una marcando una casilla. La recomendada va la primera; si ninguna se sostiene más que otra, se dice en `Respuesta recomendada` y se pone primera la más fácil de deshacer. «Otra» no la pones tú: la añade quien escribe la duda.

No escribes en ningún fichero: lo apunta quien te llama, donde le toque (ver su `SKILL.md`). Con `A HUMANO`, quien llama lo pasa a `dudas.md` con el formato de `formatos.md` de `do-factory-comun`, con sus `Opciones`.
