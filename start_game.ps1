$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "==============================================" -ForegroundColor Green
Write-Host "  PitchChronicle 历史足球经理 (2010-2026)" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Green
Write-Host "正在启动后端服务 (http://127.0.0.1:8000)..." -ForegroundColor Cyan
Set-Location $Root
Start-Process "http://127.0.0.1:8000"
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
