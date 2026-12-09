@echo off
rem Double-click to serve the Menhir dashboard and open it in the browser.
cd /d "%~dp0"

where python >nul 2>nul
if not errorlevel 1 goto run_python
where py >nul 2>nul
if not errorlevel 1 goto run_py

echo Python 3 is not installed. Get it from https://www.python.org/downloads/
echo Or open index.html directly in a browser.
goto end

:run_python
python serve.py %*
goto end

:run_py
py -3 serve.py %*

:end
pause
