// Package git maneja el clon propio del Engine con el git del sistema, lanzado con proc. No usa
// go-git: el merge, merge --squash y merge-tree son exactamente los de git, el mismo que usan la
// persona y los agentes.
//
// Lo que no se ve en el código:
//
//   - El token va en el entorno de cada orden (GIT_CONFIG_COUNT/KEY/VALUE, la cabecera
//     Authorization solo para https://github.com/): ni en los argumentos, que salen en ps, ni en
//     .git/config o en la URL, porque el clon es el workspace de los sandboxes.
//   - La historia no se reescribe nunca: ninguna orden lleva -f, una opción --force*, un refspec
//     propio con +, branch -D ni switch -C. Las refs origin/* solo reflejan GitHub.
//   - La única rama local es la de desarrollo. Las issue-N se trabajan sobre origin/issue-N con
//     HEAD separado: una issue-N local atrasada o con commits sin subir solo se arreglaría
//     forzando.
package git
