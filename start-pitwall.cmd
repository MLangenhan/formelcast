@echo off
rem Doppelklick-Start fuer Pitwall. Argumente werden an start-pitwall.ps1 weitergegeben.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-pitwall.ps1" %*
if errorlevel 1 pause
