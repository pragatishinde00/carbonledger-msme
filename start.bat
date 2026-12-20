@echo off
rem CarbonLedger MSME - starts a local web server and opens the browser.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is required. Install it from https://nodejs.org & pause & exit /b 1)
start "" "http://localhost:5173/"
node tools\server.mjs 5173
