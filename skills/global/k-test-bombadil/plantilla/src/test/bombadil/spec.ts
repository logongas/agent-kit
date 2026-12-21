// Especificación de Bombadil de la exploración libre (skill k-test-bombadil). Bombadil usa todo lo que exporta este módulo, y solo eso.
// Parte de los valores por defecto sin back, forward ni reload (deshacen el recorrido) y añade el login y la espera mientras la app carga.
// Se ajusta a la app con references/explorar.md del skill: clics en elementos no semánticos, noConsoleErrors con contexto, errores esperados.
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";

export { noHttpErrorCodes, noUncaughtExceptions, noUnhandledPromiseRejections, noConsoleErrors } from "@antithesishq/bombadil/browser/defaults/properties";
export { clicks, inputs, scroll, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";

// TODO del proyecto: un usuario de los datos de demo.
const USUARIO = "usuario";
const CONTRASENA = "contrasena";

const pantalla = extract((state) => ({
    login: state.document.querySelector("input[type=password]") !== null,
    vacia: state.document.querySelectorAll("button, a[href], input").length === 0,
}));

// Rellena el formulario de login y lo envía. Corre en la página: tiene que ser autocontenida.
// Setter nativo + evento input: con React, `input.value = ...` a secas no se entera.
const entrar = registerCustomAction("entrar", async (document, window, usuario: string, contrasena: string) => {
    const password = document.querySelector<HTMLInputElement>("input[type=password]");
    const campoUsuario = password?.form?.querySelector<HTMLInputElement>("input:not([type=password]):not([type=checkbox]):not([type=hidden])");
    if (!password || !campoUsuario) return;
    const poner = (input: HTMLInputElement, valor: string) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set?.call(input, valor);
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
    };
    poner(campoUsuario, usuario);
    poner(password, contrasena);
    await new Promise((resolve) => setTimeout(resolve, 200));
    password.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
});

// Con el login a la vista (al empezar o si un clic cierra la sesión), entra.
export const iniciarSesion = actions(() => [entrar(USUARIO, CONTRASENA)]).when(() => pantalla.current.login);

// Mientras la app no ha pintado nada se espera: sin acciones posibles, Bombadil para con «no actions available».
export const esperarSiVacia = actions(() => (pantalla.current.vacia ? ["Wait" as const] : []));
