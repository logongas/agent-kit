@echo off
rem human-markdown: lanzador del CLI de human-markdown (build, start y stop).
rem La app compilada esta en el propio kit, en lib\app.
rem Uso: human-markdown.cmd build^|start^|stop --spec CARPETA\spec.json [opciones]
rem El equivalente en bash para Linux y Git Bash es human-markdown.sh, de esta misma carpeta.
where node >nul 2>&1
if errorlevel 1 goto sinnode
node "%~dp0lib\app\back\dist\cli.js" %*
exit /b %errorlevel%

:sinnode
>&2 echo human-markdown: falta node (20 o posterior).
exit /b 1
