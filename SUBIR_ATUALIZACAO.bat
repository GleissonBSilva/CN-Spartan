@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".git\index.lock" del /f /q ".git\index.lock"
git add -A
git commit -m "chore: update Cine Spartan production deploy on Vercel"
git push origin main
echo ===================================================
echo   ATUALIZACAO ENVIADA COM SUCESSO PARA A VERCEL!
echo ===================================================
pause
