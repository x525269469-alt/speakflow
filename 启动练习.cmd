@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
set "PYTHON_CMD=py -3"
py -3 -I -S -c "import sys;sys.exit(sys.version_info < (3,11))" >nul 2>&1
if errorlevel 1 (
    python -I -S -c "import sys;sys.exit(sys.version_info < (3,11))" >nul 2>&1
    if errorlevel 1 (
        echo SpeakFlow requires Python 3.11 or later. Install Python and reopen this file.
        pause
        exit /b 1
    )
    set "PYTHON_CMD=python"
)
%PYTHON_CMD% -I -S -B -X utf8 -c "import sys,runpy;sys.path.append('.');runpy.run_module('app',run_name='__main__')"
if errorlevel 1 pause
