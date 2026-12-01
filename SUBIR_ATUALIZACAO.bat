@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".git\index.lock" del /f /q ".git\index.lock"
git add -A
git commit -m "perf(deploy): remove heavy APKs from public, optimize assets/proxy and add Cloudflare Pages support"
git push origin main
echo ===================================================
echo   ATUALIZACAO ENVIADA COM SUCESSO PARA O GITHUB!
echo   (Cloudflare Pages / Vercel atualizarão em seguida)
echo ===================================================
pause
