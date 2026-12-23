@echo off
cd /d "%~dp0"
if not exist data\maeda.db node --no-warnings src\seed.js
set PORT=3000
node --no-warnings src\server.js
pause
