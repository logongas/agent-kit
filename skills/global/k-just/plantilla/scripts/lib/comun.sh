# shellcheck shell=bash
# Código común de los scripts que lanza el justfile. Se carga con `source`, no se ejecuta.
# Las variables (back_port, front_port, db_port...) las exporta el justfile (`set export`).

: "${back_port:?Lanza el script con just, que exporta las variables}"
: "${front_port:?Lanza el script con just, que exporta las variables}"
: "${db_port:?Lanza el script con just, que exporta las variables}"

# Datos de los servicios (los de la plantilla; cada proyecto pone los suyos).
back_url="http://localhost:${back_port}"
front_url="http://localhost:${front_port}"
db_url="jdbc:postgresql://localhost:${db_port}/app"
db_user="app"
db_password="app"

# Sale con 0 si alguien escucha en el puerto $1.
# Con `ss` si está y funciona; si no (Git Bash en Windows no lo tiene), intenta conectarse con /dev/tcp de bash.
puerto_ocupado() {
    local salida
    if salida=$(ss -Hltn "sport = :$1" 2>/dev/null); then
        [ -n "$salida" ]
    else
        (exec 3<>"/dev/tcp/localhost/$1") 2>/dev/null
    fi
}

# Sale del script con error si la app no está arrancada.
exigir_app_arrancada() {
    puerto_ocupado "$back_port" || { echo "La app no está arrancada: lanza antes start" >&2; exit 1; }
}

# Sale del script con error si no es seguro que la base de datos es la de desarrollo. En la duda, no se borra.
# Cómo se sabe lo decide cada proyecto, que lo escribe aquí.
exigir_bd_desarrollo() {
    sin_implementar
}

# Para los scripts que aún no tienen código: falla, para que una receta vacía nunca parezca que pasa.
sin_implementar() {
    echo "ERROR: $(basename "$0") no está implementado" >&2
    exit 1
}

# JSON de los servicios, en una línea: es el formato del contrato, no se cambia (ver use-just.md).
# Recibe `running` (true o false) de back, front y db.
servicios_json() {
    local rb=",\"running\":$1" rf=",\"running\":$2" rd=",\"running\":$3"
    printf '{"services":{"back":{"url":"%s"%s},"front":{"url":"%s"%s},"db":{"url":"%s","user":"%s","password":"%s"%s}}}\n' \
        "$back_url" "$rb" "$front_url" "$rf" "$db_url" "$db_user" "$db_password" "$rd"
}
