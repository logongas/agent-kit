"""Errores comunes de agent-sandbox."""


class UsageError(Exception):
    """Error de uso (argumentos mal o una carpeta que no es lo esperado): no hay ejecución.

    `cli.main` lo convierte en un mensaje por el error estándar y el código 2.
    """


class BusyError(Exception):
    """Ya hay una ejecución en marcha en esa carpeta de proyecto (igual, que la contiene o dentro de ella),
    o con esa misma carpeta de resultados. `cli.main` lo convierte en un mensaje y el código 6 (`busy`).

    `entry` es la entrada del registro (`registry.Entry`) de la ejecución que ocupa el sitio.
    """

    def __init__(self, message, entry=None):
        super().__init__(message)
        self.entry = entry
