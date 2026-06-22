@echo off
start "main-server" cmd /c npx tsx server.ts
timeout /t 5
echo Verifying servers started...
netstat -an | findstr 3000
