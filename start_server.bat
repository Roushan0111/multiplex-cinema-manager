@echo off
title Cinemax Luxe - Multiplex Cinema Manager
cd /d "%~dp0"

echo ===================================================
echo     CINEMAX LUXE - MULTIPLEX CINEMA MANAGER
echo ===================================================
echo.

:: Check if Node.js is installed
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in your PATH!
    echo Please install Node.js from https://nodejs.org/
    echo.
    pause
    exit /b
)

:: Check if .env exists
if not exist ".env" (
    echo [WARNING] .env file not found!
    echo Creating .env from .env.example if available...
    if exist ".env.example" copy ".env.example" ".env" >nul
)

:: Check if node_modules exists
if not exist "node_modules\" (
    echo [INFO] Installing required dependencies...
    call npm install
    echo.
)

echo [INFO] Starting server on http://localhost:3000 ...
echo [INFO] Opening default browser...
echo.

:: Open the browser after 2 seconds in the background
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

:: Start the Express server
node server.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Server stopped with an error!
    pause
)
