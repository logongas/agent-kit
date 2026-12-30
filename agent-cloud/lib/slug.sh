# shellcheck shell=bash
# El título acortado (slug) de las ramas issue_<nnn>_<slug>. Se carga con `source`, nunca se ejecuta:
# lo usan orden.sh y los scripts de los jobs. Solo bash 4, sin otras órdenes.

# ac_slug TITULO -- escribe el título con las reglas de skills/global/do-git-issue-create/SKILL.md: en
# minúsculas, sin tildes, sin artículos, preposiciones, conjunciones ni muletillas y como mucho 5
# palabras unidas por "_". Solo lleva [a-z0-9_], lo que acepta git-manager.sh, y nunca está vacío.
ac_slug() {
    # En bytes, para que no dependa del idioma de la máquina.
    local LC_ALL=C
    local texto=$1 par palabra slug="" cuantas=0
    local vacias=" a al ante bajo como con contra de debe deben del desde durante e el en entre hacia \
hasta hay la las lo los mediante ni o para pero por que se segun si sin sobre tras u un una unas unos y "

    for par in áa Áa àa Àa äa Äa âa Âa ãa Ãa ée Ée èe Èe ëe Ëe êe Êe íi Íi ìi Ìi ïi Ïi îi Îi \
        óo Óo òo Òo öo Öo ôo Ôo õo Õo úu Úu ùu Ùu üu Üu ûu Ûu ñn Ñn çc Çc; do
        texto=${texto//"${par%?}"/"${par: -1}"}
    done
    texto=${texto//$'\xcc'?/} # Las tildes que van sueltas detrás de su letra (U+0300 a U+033F).
    texto=${texto,,}
    texto=${texto//[^a-z0-9]/ }

    # Sin comillas para separar las palabras: ya no quedan comodines.
    for palabra in $texto; do
        [[ $vacias != *" $palabra "* ]] || continue
        slug+=${slug:+_}$palabra
        cuantas=$((cuantas + 1))
        ((cuantas < 5)) || break
    done
    slug=${slug:0:60}
    slug=${slug%_}
    printf '%s' "${slug:-trabajo}"
}
