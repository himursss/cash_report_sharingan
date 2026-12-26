@echo off
echo ============================================
echo   Cash Report ^| Sharingan - Starting...
echo ============================================

cd /d "%~dp0"

:: Check if node_modules exists
if not exist "node_modules" (
  echo Installing dependencies...
  npm install
)

:: Check if database exists
if not exist "database\database.db" (
  echo Initializing database...
  node server/init-db.js
)

echo.
echo Server starting on http://localhost:3000
echo.
start "" http://localhost:3000
node server/index.js
pause
