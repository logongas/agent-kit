@echo off
rem agent-progress: barras de progreso de las tareas de un plan, en una ventana nueva.
rem Solo elige el python y lanza lib\progreso.py. Nunca instala nada: el venv con Rich lo crea
rem agent-kit-install. Python: el del venv si existe; si no, el primero de python3, python o py
rem que pueda importar rich; si ninguno, error.
rem Uso: agent-progress.cmd [--refresco SEGUNDOS] [--panel ID | --sin-herdr] [--en-esta-terminal] <plan>\tareas.md
rem El equivalente en bash para Linux y Git Bash es agent-progress.sh, de esta misma carpeta.
setlocal
set "DATOS=%XDG_DATA_HOME%"
if not defined DATOS set "DATOS=%USERPROFILE%\.local\share"
set "VENV=%DATOS%\agent-progress\venv\Scripts\python.exe"
rem PY lleva sus comillas si es una ruta: un python.bat (pyenv-win) no se puede llamar entre ellas.
set "PY="
if exist "%VENV%" set PY="%VENV%"
if not defined PY for %%P in (python3 python py) do if not defined PY call :probar %%P
if defined PY goto lanzar
>&2 echo agent-progress: falta Rich: lanza agent-kit-install
exit /b 1

rem El call hace falta si el python es un .bat (pyenv-win): sin el no se vuelve aqui.
:probar
call %1 -c "import rich" >nul 2>&1
if "%errorlevel%"=="0" set "PY=%1"
exit /b 0

:lanzar
%PY% -B "%~dp0lib\progreso.py" %*
exit /b %errorlevel%
