// Package github es todo lo que el Engine lee y escribe en GitHub. No habla con la API: lanza las
// órdenes del kit github-issue.sh y github-kanban.sh con proc, lee su --json y traduce su código de
// salida a los errores de Client.
//
// Cada método de Client y la orden que lo resuelve:
//
//   - Account: github-issue.sh whoami.
//   - OpenIssues e Issue: github-issue.sh list y view.
//   - Comments y Comment: github-issue.sh view --comments y comment.
//   - Permission y Editors: github-issue.sh permission y comment-editors.
//   - EnsureLabel: github-issue.sh label create --force.
//   - AddLabel y RemoveLabel: github-issue.sh edit.
//   - RemoveLabelEverywhere: github-issue.sh list --label y un edit por issue.
//   - Close y SetIssueStatus: github-issue.sh close y status --skip-closed.
//   - EnsureBoard, Cards y Move: github-kanban.sh ensure, items y move.
//
// Lo que no se ve en el código:
//
//   - Los mensajes de error de las órdenes son parte de su contrato: varios códigos de salida solo
//     se distinguen por el mensaje (agents_wiki/github/ADR.md, ADR-01).
//   - list no trae el cuerpo de los issues, así que OpenIssues los da sin Body.
//   - Aquí no hay nada de ramas: saber si una existe es cosa de git.
package github
