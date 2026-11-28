@echo off
chcp 65001 >nul
echo ===================================================
echo   RESTAURANDO ARQUIVOS DO PROJETO (GIT RESTORE)
echo ===================================================
cd /d "%~dp0"

if exist ".git\index.lock" del /f /q ".git\index.lock"

echo Restaurando alterações não comitadas...
git restore .

echo.
git status

echo ===================================================
echo   RESTAURAÇÃO CONCLUÍDA COM SUCESSO!
echo ===================================================
pause
