@echo off
setlocal
title After Dark Video Bot
cd /d "%~dp0"
if not exist "%~dp0package.json" (echo This is still inside the zip. Right-click the zip, pick Extract All, then open EZSetup.bat in the new folder. & goto stopped)
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links"
call :findffmpeg

where node >nul 2>nul || call :get "Node.js" OpenJS.NodeJS.LTS node || goto stopped
findstr /b /r "FFMPEG_PATH=." .env >nul 2>nul || where ffmpeg >nul 2>nul || call :get "ffmpeg" Gyan.FFmpeg ffmpeg || goto stopped
node -e "const [a,b]=process.versions.node.split('.');process.exit(a>22||(a==22&&b>=13)?0:1)" || (echo Your Node.js is too old. In PowerShell run: winget upgrade OpenJS.NodeJS.LTS & goto stopped)

if not exist .env copy .env.example .env >nul
set AGENT_LAUNCHER=1
set OPEN_PAGE=1
if /i "%~1"=="again" set OPEN_PAGE=

:begin
rem An update that is ready goes in here, while the bot is closed. It may replace this very
rem file, so Windows has to have read everything up to the last bracket before it does.
(
node utils\update-files.mjs start
if errorlevel 75 if not errorlevel 76 (start "" cmd /c .\EZSetup.bat again & exit /b)
if errorlevel 1 goto stopped
)

node utils\update-files.mjs parts
if not errorlevel 1 goto run
echo.
echo Getting the parts it needs. This takes a minute or two, the first time and after some updates.
call npm install --omit=dev --no-fund --no-audit || (echo That didn't work. The reason is above. & goto stopped)

:run
echo.
echo The page opens in your browser. Keep this window open while you use it.
node index.js
if errorlevel 75 if not errorlevel 76 (set OPEN_PAGE=& goto begin)
if not errorlevel 1 goto stopped
if errorlevel 2 goto stopped
(
node utils\update-files.mjs failed
if errorlevel 75 if not errorlevel 76 (start "" cmd /c .\EZSetup.bat again & exit /b)
)

:stopped
pause
exit /b

:get
echo.
echo This needs %~1, which is free. Windows can download it from its maker now.
choice /c YN /m "Install %~1"
if errorlevel 2 exit /b 1
where winget >nul 2>nul || (echo This Windows has no winget. Get App Installer from the Microsoft Store, then open this file again. & exit /b 1)
winget install -e --id %~2 --source winget
call :findffmpeg
where %~3 >nul 2>nul && exit /b 0
echo If the install finished, close this window and open EZSetup.bat again, so Windows can find it.
exit /b 1

:findffmpeg
rem Without admin rights, winget puts ffmpeg in a folder that isn't on the PATH.
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*") do for /d %%E in ("%%D\ffmpeg-*") do if exist "%%E\bin\ffmpeg.exe" set "PATH=%PATH%;%%E\bin"
exit /b 0
