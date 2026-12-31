# Dudas y trabajo pendiente del instalador

Cuando no quede nada, este fichero se borra.

## Sin comprobar

- `bin/tests/vm/probar.py --sandbox` de principio a fin: necesita entrar con las cuentas de Docker y de Claude.
- `/do-plan-aplicar` en el sandbox en una máquina nueva: abre una ventana y las de prueba no tienen escritorio.
- La imagen de agent-sandbox con `/etc/agent-kit-sitio`: hay que reconstruirla con `agent-sandbox.sh setup`.

## ¿Se puede lanzar `setup` sin volver a entrar en la sesión? — Por probar

En una máquina nueva, el instalador mete a la persona en los grupos `kvm` y `docker`, y Linux no los aplica hasta que vuelve
a entrar. Por eso no ofrece `setup` y lo deja pendiente. Quizá se puede con `sg`, que lanza una orden con un grupo nuevo
sin salir: `sg docker -c "sg kvm -c 'agent-sandbox.sh setup'"`.

- Hay que probarlo en una máquina virtual, también que el daemon de sbx que se arranque así sirva después.
- Aunque funcione, la persona tiene que volver a entrar para usar el sandbox desde sus terminales.
- Si no funciona, se queda como está.
