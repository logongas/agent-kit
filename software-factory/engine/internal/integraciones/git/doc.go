// Package git lee el clon propio del Engine y sus worktrees, y escribe en ellos solo en local, con
// el git del sistema lanzado con proc. No usa go-git: es el mismo git que usan la persona, los
// agentes y git-manager. Lo que sube a GitHub, lo que toca la rama de desarrollo y los merges son de
// git-manager (integraciones/gitmanager).
//
// Lo que no se ve en el código:
//
//   - El token va en el entorno de cada orden (GIT_CONFIG_COUNT/KEY/VALUE, la cabecera
//     Authorization solo para https://github.com/): ni en los argumentos, que salen en ps, ni en
//     .git/config o en la URL, porque los agentes montan el clon y sus worktrees.
//   - La historia publicada no se reescribe nunca: ninguna orden lleva -f, una opción --force*, un
//     refspec propio con +, branch -D ni switch -C. Las refs origin/* solo reflejan GitHub.
package git
