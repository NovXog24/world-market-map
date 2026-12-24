@echo off
rem World Market Map: first start sets everything up inside this folder, later starts just open it.
rem Nothing is installed outside this folder. To remove the program, delete the folder.
setlocal
cd /d "%~dp0"
set "PY="
for %%V in (3.13 3.12 3.14) do if not defined PY ( py -%%V -c "import sys" >nul 2>&1 && set "PY=py -%%V" )
if not defined PY ( python -c "import sys; sys.exit(sys.version_info < (3, 12))" >nul 2>&1 && set "PY=python" )
if not defined PY (
  echo World Market Map needs Python 3.12 or newer. Get it from https://www.python.org/downloads/ and start this again.
  pause
  exit /b 1
)
if /i "%~1"=="--demo" goto demo
.venv\Scripts\python.exe -c "import yfinance" >nul 2>&1 && goto run
echo First start: getting the price library. This takes about a minute.
%PY% -m venv .venv
.venv\Scripts\python.exe -m pip install --quiet --disable-pip-version-check --require-hashes --only-binary :all: -r requirements.lock
if errorlevel 1 (
  echo That did not work, so here is the demo with made-up prices.
  goto fallback
)
:run
.venv\Scripts\python.exe -m worldmap %*
if errorlevel 1 pause
exit /b
:fallback
%PY% -m worldmap --demo %*
exit /b
:demo
%PY% -m worldmap %*
