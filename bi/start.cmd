@echo off
cd /d "%~dp0"
python prism.py --open
if errorlevel 1 pause
