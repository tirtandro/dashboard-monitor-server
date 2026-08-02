@echo off
echo === Dashboard Pemantau Server ===
echo.

:: Kill existing instances
taskkill /F /IM OpenHardwareMonitor.exe >nul 2>&1

:: Start Open Hardware Monitor (as Administrator for WMI sensor access)
echo [1/3] Starting Open Hardware Monitor...
powershell -Command "Start-Process '%~dp0tools\OpenHardwareMonitor\OpenHardwareMonitor\OpenHardwareMonitor.exe' -Verb RunAs"
timeout /t 4 /nobreak >nul

:: Start temperature sidecar (queries OHM WMI, writes to data/temps.json)
echo [2/3] Starting temperature sidecar...
powershell -Command "Start-Process powershell -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File ""%~dp0scripts\temp-sidecar.ps1""' -Verb RunAs"
timeout /t 3 /nobreak >nul

:: Start Node.js dashboard
echo [3/3] Starting dashboard on port 3847...
echo.
echo Access URLs:
echo   Local    : http://localhost:3847
echo   Tailscale: http://100.118.236.64:3847
echo.
node "%~dp0server.js"
