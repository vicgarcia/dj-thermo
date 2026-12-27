@echo off
rem the installed dj-thermo command for cmd and powershell; see dj-thermo beside it
setlocal
set ELECTRON_RUN_AS_NODE=1
"%~dp0..\..\dj-thermo.exe" "%~dp0..\app.asar\out\main\cli.js" %*
exit /b %errorlevel%
