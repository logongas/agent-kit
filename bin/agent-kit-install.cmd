@echo off
rem Lanzador de agent-kit-install.py: busca un python 3.8 o posterior y le pasa los argumentos.
rem Uso: agent-kit-install.cmd [opciones del instalador]
rem El equivalente en bash para Linux es agent-kit-install.sh, de esta misma carpeta.
setlocal
set "PYTHON="
for %%P in (python3 python py) do if not defined PYTHON call :probar %%P
if defined PYTHON goto lanzar
>&2 echo Falta python 3.8 o posterior (se ha probado python3, python y py)
exit /b 1

rem Se ejecuta python para probarlo: asi se evita el falso python3 de la Microsoft Store.
rem El call hace falta si el python es un .bat (pyenv-win): sin el no se vuelve aqui.
:probar
call %1 -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>&1
if "%errorlevel%"=="0" set "PYTHON=%1"
exit /b 0

:lanzar
%PYTHON% "%~dp0lib\agent-kit-install.py" %*
exit /b %errorlevel%
