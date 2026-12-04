# Skills de Java

Los skills de esta carpeta no son nuestros: son copias de repositorios de terceros. No se editan aquí, porque los cambios se pierden al actualizarlos.

| Skill                   | Origen                                                                                                                                                                                                              | Carpeta en el origen             | Licencia                                                     |
|-------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------|--------------------------------------------------------------|
| `java-spring-framework` | [ayrtonaldayr/agent-skill-java-spring-framework](https://github.com/ayrtonaldayr/agent-skill-java-spring-framework). Ficha en [skills.sh](https://www.skills.sh/ayrtonaldayr/agent-skill-java-spring-framework/java-spring-framework) | `skills/java-spring-framework/` | MIT (lo dice su `package.json`; el repositorio no tiene `LICENSE`) |

El repositorio también trae un CLI de Node (`create-spring-app`) y plantillas de Maven y Gradle. El skill no los usa, así que aquí solo está la carpeta del skill.

No se usa `npx skills add` porque instala en el proyecto, y aquí los queremos en el kit para enlazarlos con `agent-kit-install.sh --grupos java`. Por eso se copian a mano.

## Actualizar

Desde la raíz del kit:

```bash
D=$(mktemp -d)
git clone --depth 1 https://github.com/ayrtonaldayr/agent-skill-java-spring-framework.git "$D/spring"

rm -rf skills/java/java-spring-framework
cp -r "$D/spring/skills/java-spring-framework" skills/java/

rm -rf "$D"
git diff --stat skills/java
```

Antes de commitear:

- Revisa el diff y comprueba que solo traen Markdown. Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará el agente.
- Si el repositorio añade un `LICENSE`, cópialo dentro de la carpeta del skill y actualiza la tabla.
- Si un skill ha cambiado de nombre de carpeta o se ha movido en su repositorio, actualiza la tabla y los comandos de arriba.
- Si se añade o se borra un skill de este grupo, vuelve a lanzar `agent-kit-install.sh` en los proyectos que lo usan. Si solo cambia su contenido, no hace falta, porque los proyectos lo ven a través del enlace.
