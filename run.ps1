# One-command local launcher for Windows (PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "=== Mizan AI — Demo ishga tushirilmoqda ===" -ForegroundColor Green

if (-not (Test-Path "backend\.venv\Scripts\python.exe")) {
    Write-Host "Virtual muhit topilmadi. Avval Python venv va pip install bajaring." -ForegroundColor Red
    exit 1
}

Write-Host "[1/3] Sintetik ma'lumotlarni tekshirish..." -ForegroundColor Cyan
Push-Location backend
.\.venv\Scripts\python.exe -m app.seed
Pop-Location

Write-Host "[2/3] FastAPI backend (http://127.0.0.1:8000) ishga tushirilmoqda..." -ForegroundColor Cyan
$backend = Start-Process -FilePath "backend\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
    -WorkingDirectory (Join-Path $PSScriptRoot "backend") `
    -PassThru

Write-Host "[3/3] React + Vite frontend (http://localhost:5173) ishga tushirilmoqda..." -ForegroundColor Cyan
Write-Host "Ilovani oching: http://localhost:5173" -ForegroundColor Yellow
Write-Host "To'xtatish uchun Ctrl+C bosing." -ForegroundColor Gray

try {
    Push-Location frontend
    npm run dev
} finally {
    Pop-Location
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force
    }
}
