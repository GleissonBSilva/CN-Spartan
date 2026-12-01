@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ===================================================
echo   PUBLICANDO CINE SPARTAN NO CLOUDFLARE PAGES
echo   (Banda ilimitada gratuita + Edge Functions)
echo ===================================================

echo [1/2] Gerando build otimizado de producao...
call npm.cmd run build
if errorlevel 1 (
    echo ERRO ao gerar o build!
    pause
    exit /b 1
)

echo [2/2] Enviando para o Cloudflare Pages (projeto: cn-spartan)...
echo (Na primeira vez, uma janela do navegador abrira para autorizar sua conta Cloudflare gratuita)
call npx.cmd wrangler pages deploy dist --project-name=cn-spartan --branch=main

echo ===================================================
echo   PROCESSO FINALIZADO!
echo   Acesse: https://cn-spartan.pages.dev
echo ===================================================
pause
