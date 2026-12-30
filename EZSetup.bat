@echo off
setlocal
title After Dark Video Bot
cd /d "%~dp0"
rem What it was started with. "icon": from the icon on the Desktop, so this window is small and out of
rem the way. "again": right after an update.
set ICON=
set AGAIN=
for %%a in (%*) do (
  if /i "%%~a"=="icon" set ICON=1
  if /i "%%~a"=="again" set AGAIN=1
)
set MIN=
set HOW=again
if defined ICON set MIN=/min
if defined ICON set HOW=again icon
if not exist "%~dp0package.json" (echo This is still inside the zip. Right-click the zip, pick Extract All, then open EZSetup.bat in the new folder. & goto stopped)
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links;%LOCALAPPDATA%\Programs\ffmpeg\bin"
call :findffmpeg
rem Windows 10 from version 1809 (build 17763), or Windows 11. An older one is told so right here.
set BUILD=99999
for /f "tokens=6 delims=[]. " %%a in ('ver') do set "BUILD=%%a"
if %BUILD% LSS 17763 echo This Windows is too old for the bot. It needs Windows 10 version 1809 or later, or Windows 11. Run Windows Update first.

where node >nul 2>nul
if errorlevel 1 call :get "Node.js" OpenJS.NodeJS.LTS node
if errorlevel 1 goto stopped
findstr /b /r "FFMPEG_PATH=." .env >nul 2>nul
if errorlevel 1 where ffmpeg >nul 2>nul
if errorlevel 1 call :get "ffmpeg" Gyan.FFmpeg ffmpeg
if errorlevel 1 goto stopped
node -e "const [a,b]=process.versions.node.split('.');process.exit(a>22||(a==22&&b>=13)?0:1)" || (echo Your Node.js is too old. Open nodejs.org, download the Windows installer that says LTS and run it. Then open this file again. & goto stopped)
rem Open already? Then only its page opens. An update must never go in while the bot runs.
if not defined AGAIN (node utils\running.mjs && exit /b 0)

if not exist .env copy .env.example .env >nul
set AGENT_LAUNCHER=1
set OPEN_PAGE=1
if defined AGAIN set OPEN_PAGE=

:begin
rem An update that is ready goes in here, while the bot is closed. It may replace this very
rem file, so Windows has to have read everything up to the last bracket before it does.
(
node utils\update-files.mjs start
if errorlevel 75 if not errorlevel 76 (start "After Dark Video Bot" %MIN% cmd /c .\EZSetup.bat %HOW% & exit /b)
if errorlevel 1 goto stopped
)

node utils\update-files.mjs parts
if not errorlevel 1 goto run
if defined ICON goto show
echo.
echo Getting the parts it needs. This takes a minute or two, the first time and after some updates.
call npm install --omit=dev --no-fund --no-audit || (echo That didn't work. The reason is above. & goto stopped)

:run
echo.
echo The bot opens in its own window. Keep this black window open while you use it. You can make it small.
echo To close the bot, press Quit at the top of its page.
node index.js
rem 4: you pressed Quit, or it was open already.
if errorlevel 4 if not errorlevel 5 exit /b 0
if errorlevel 75 if not errorlevel 76 (set OPEN_PAGE=& goto begin)
if not errorlevel 1 if defined ICON exit /b 0
if not errorlevel 1 goto stopped
if errorlevel 2 goto stopped
(
node utils\update-files.mjs failed
if errorlevel 75 if not errorlevel 76 (start "After Dark Video Bot" %MIN% cmd /c .\EZSetup.bat %HOW% & exit /b)
)

:stopped
rem Nobody sees what a small window says. So it starts once more in a big one.
if defined ICON goto show
pause
exit /b

:show
start "After Dark Video Bot" cmd /c .\EZSetup.bat
exit /b

:get
if defined ICON exit /b 1
echo.
echo This needs %~1, which is free. Windows can download it from its maker now.
choice /c YN /m "Install %~1"
if errorlevel 2 exit /b 1
call :usewinget %~2 %~3
if not errorlevel 1 exit /b 0
rem No winget, or it couldn't do it. Then it comes straight from its maker.
echo.
echo Windows' own installer couldn't get it, so now it comes straight from its maker.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0utils\get-parts.ps1" %~3
where %~3 >nul 2>nul
if not errorlevel 1 exit /b 0
where winget >nul 2>nul
if not errorlevel 1 goto notyet
echo.
echo One more way: the Microsoft Store page of App Installer opens now.
echo   1. Press Get, Install or Update there, and wait until it's done.
echo   2. Come back to this window and press a key.
start "" "https://apps.microsoft.com/detail/9nblggh4nns1"
pause
call :usewinget %~2 %~3
if not errorlevel 1 exit /b 0
:notyet
echo.
echo %~1 isn't in yet. If an install did finish, close this window and open EZSetup.bat again.
if /i "%~3"=="node" echo Or get it by hand: open nodejs.org, download the Windows installer that says LTS, run it, then open EZSetup.bat again.
if /i "%~3"=="ffmpeg" echo Or get it by hand: the steps are in GUIDE.md, under "Windows can't find winget".
exit /b 1

:usewinget
rem winget can be on the PC without being on the PATH, or without being set up for you yet. The command
rem is Microsoft's own way to set it up. If App Installer is open it may say no, and nothing is lost.
set "PATH=%PATH%;%LOCALAPPDATA%\Microsoft\WindowsApps"
where winget >nul 2>nul
if errorlevel 1 powershell -NoProfile -Command "try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop } catch { }" >nul 2>nul
where winget >nul 2>nul
if errorlevel 1 exit /b 1
winget install -e --id %~1 --source winget
call :findffmpeg
where %~2 >nul 2>nul
if errorlevel 1 exit /b 1
exit /b 0

:findffmpeg
rem Without admin rights, winget puts ffmpeg in a folder that isn't on the PATH.
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*") do for /d %%E in ("%%D\ffmpeg-*") do if exist "%%E\bin\ffmpeg.exe" set "PATH=%PATH%;%%E\bin"
exit /b 0
