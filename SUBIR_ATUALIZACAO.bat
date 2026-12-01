@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".git\index.lock" del /f /q ".git\index.lock"

echo [1/3] Enviando codigo atualizado para o GitHub...
git add -A
git commit -m "chore: update Cine Spartan production deploy"
git push origin main

echo [2/3] Compilando versao de producao Web...
call npm.cmd run build
if errorlevel 1 (
    echo ERRO no build web!
    pause
    exit /b 1
)

echo [3/3] Publicando em https://cn-spartan.pages.dev (Cloudflare Pages)...
call npx.cmd wrangler pages deploy dist --project-name cn-spartan --branch main --commit-dirty=true

echo ===================================================
echo   ATUALIZACAO PUBLICADA COM SUCESSO!
echo   Site online: https://cn-spartan.pages.dev
echo ===================================================
pause
