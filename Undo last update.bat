@echo off
rem Puts the version from before the last update back. Your videos, keys and voice stay.
cd /d "%~dp0"
echo Close the bot's black window first, if it's open.
pause
(
node utils\update-files.mjs undo
pause
exit /b
)
