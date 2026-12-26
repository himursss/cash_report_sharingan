@echo off
echo WARNING: This will reset the database!
pause
cd /d "%~dp0"
if exist "database\database.db" del "database\database.db"
node server/init-db.js
echo Database reset complete.
pause
