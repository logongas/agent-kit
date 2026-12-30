---
name: do-test-revisar
description: Revisa los tests que se han cambiado y comprueba que siguen verificando lo importante - para cada uno mira qué comprobaba antes, qué comprueba ahora y por qué ha cambiado (el plan, git), y lo rechaza si se ha relajado un test que había encontrado un error de verdad, si ha perdido una comprobación importante sin un cambio intencionado del comportamiento o si ya no puede fallar; en la duda, también. Solo dictamina - no modifica nada ni ejecuta los tests. Acaba bien (✅) si todos valen; acaba mal (❌) si rechaza alguno, con su motivo, o si no puede revisarlos. Argumentos, todos opcionales - los ficheros de test (sin ellos, los que tienen cambios sin commitear), el plan que da la intención y la carpeta con las copias de antes de cambiarlos. Usar cuando se pida revisar los cambios en los tests o comprobar que un test cambiado, relajado o reescrito sigue valiendo.
argument-hint: "[ficheros de test...] [--plan <plan.md>] [--antes <carpeta de copias>]"
---

# /do-test-revisar [tests...] [--plan <plan.md>] [--antes <carpeta>]

Juzga los cambios que otro ha hecho en los tests: si siguen verificando lo importante o si se han cambiado solo para que
pasen. Que un test pase no prueba nada.

**No modifica nada**: ni los tests, ni el código, ni git. Tampoco ejecuta los tests, arranca la app ni hace preguntas: lo
que no quede claro se cuenta en el informe. Lo rechazado lo deshace o lo arregla quien lo ha lanzado.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## 1. Los argumentos

Todas las rutas son relativas a la **raíz del repositorio** (`git rev-parse --show-toplevel`) o absolutas, y las órdenes se
lanzan desde esa raíz.

- **Los ficheros de test**. Pueden ser también ficheros de apoyo (fixtures, mocks, datos esperados, snapshots) y
  ficheros que ya no existen, porque se han borrado o renombrado.
- **`--plan <plan.md>`**: el plan que explica por qué ha cambiado el comportamiento.
- **`--antes <carpeta>`**: una carpeta con la copia de cada fichero tal como estaba antes del cambio que se revisa, con su
  misma ruta desde la raíz (`<carpeta>/src/test/alta.test.js`). La usa `/do-test-reparar`: cuando repara suele haber ya
  cambios sin commitear del plan, y `git diff` mezclaría los dos.

**Sin ficheros**, revisa los tests con cambios sin commitear, que salen de estas dos listas (cambiados y nuevos):

```bash
git -c core.quotePath=false diff --name-only --no-renames HEAD
git -c core.quotePath=false ls-files --others --exclude-standard
```

De ellas, quédate con los tests y sus ficheros de apoyo, según las convenciones del proyecto. Si no hay ninguno, acaba
bien (✅) diciendo que no hay tests que revisar.

Si el plan o la carpeta de copias no existen, o un fichero indicado no existe ni ahora, ni en las copias, ni en `HEAD`,
acaba mal (❌) sin revisar nada, diciendo qué falta.

## 2. Qué comprobaba antes y qué comprueba ahora

El «antes» de cada fichero es el primero de estos que exista:

1. Su copia en la carpeta de `--antes`: `diff -uN "<carpeta>/<ruta>" "<ruta>"` (si se ha borrado, sale entero como quitado).
2. Lo que hay en `HEAD`: `git diff HEAD -- "<ruta>"`. Si se ha dado `--antes` y ese fichero no tiene copia, dilo en el
   informe: el diff puede llevar cambios que no son los que se revisan.
3. Ninguno: el fichero es nuevo. No ha podido perder nada, salvo que sustituya a otro que se ha borrado; mira solo si
   puede fallar.

Lee el test entero, no solo el diff, y el código que prueba. Apunta qué comprobaciones han desaparecido, cuáles se han
relajado y cuáles se han añadido. Se puede debilitar un test sin tocar sus aserciones: con otros datos de entrada, un mock
que sustituye justo lo que se prueba, un `try` que se traga el error o un valor esperado que se ha copiado de lo que
devuelve ahora el código.

**Solo se juzga ese cambio.** Con `--antes`, lo que el plan ya había cambiado en el test (de `HEAD` a la copia) sirve para
entender la intención; si ves ahí algo malo, cuéntalo como aviso, pero no rechaces el test por ello, porque deshacer
la reparación no lo arreglaría.

## 3. Por qué ha cambiado

Busca la intención en hechos, no en lo que diga quien ha cambiado el test:

- **El plan**, si se ha dado: entero, con sus partes (`tareas-NNN.md`) y los planes de su `sources`.
- **El cambio del código**: `git diff HEAD` y los ficheros nuevos.
- **La historia del test**: `git log -p --follow -- "<ruta>"`. Una comprobación que entró con el arreglo de un error está
  ahí para que no vuelva.

Si quien lanza el skill cuenta qué fallaba antes de cambiar el test, úsalo como dato: di si el código hacía mal lo que el
test comprobaba. Su explicación de por qué lo cambió no basta: compruébala.

## 4. Decidir

**Rechaza** el test si se cumple algo de esto:

- **Tapaba un error de verdad**: el test fallaba porque el código hace algo mal, y se ha relajado o reescrito en vez de
  arreglar el código. También si se relaja la comprobación que se añadió al arreglar un error.
- **Ha perdido una comprobación importante** (un resultado, un caso límite, un error, un permiso, un dato guardado) sin un
  cambio intencionado del comportamiento que lo explique. Que el código haya cambiado no basta: el cambio tiene que ser a
  propósito.
- **Ya no puede fallar**: no comprueba nada, comprueba algo que siempre es cierto, repite el código que prueba o está
  omitido (`skip`, `only` en otro test, comentado...). Para saberlo, piensa en un error concreto del código que el test
  tendría que detectar; si no encuentras ninguno que lo ponga en rojo, no puede fallar.
- **Se ha borrado** (el fichero o un caso) y lo que comprobaba sigue existiendo. Si se ha movido a otro test, no se ha
  perdido.
- **No está claro.**

**Vale** en los demás casos. En particular, no necesitan un cambio intencionado:

- **Relajar un test demasiado estricto**: deja de exigir algo que nadie ha pedido (un texto exacto, un orden, un tiempo)
  y sigue comprobando lo importante.
- **Reescribir un test tautológico**: comprobaba cómo está hecho el código y ahora comprueba lo que hace.

Un fichero se rechaza entero, aunque solo falle uno de sus casos, porque así se deshace. Si el rechazado es un fichero de
apoyo, di a qué tests afecta.

## 5. Informe final

Es para quien lo ha lanzado, que deshace lo rechazado leyéndolo. La primera línea empieza por **✅** (todos valen) o
**❌** (hay alguno rechazado o no se ha podido revisar). Después, una viñeta por cada fichero revisado, con su ruta desde
la raíz del repositorio, sin dejarse ninguno:

```
❌ 1 de 2 tests rechazados.

- ❌ `src/test/alta.test.js`: el caso «rechaza un correo repetido» ya no comprueba el error 409. El plan no cambia eso y
  `alta.js` guarda ahora el repetido: el test había encontrado un error.
- ✅ `src/test/listado.test.js`: deja de exigir el orden, que nadie pide; sigue comprobando los elementos.
```

El motivo de un rechazo dice qué comprobación se pierde (el caso o la línea) y en qué se basa. Al final van los avisos, si
los hay. Si no se ha podido revisar, la primera línea dice por qué y no hay viñetas: ningún test está dado por bueno.
