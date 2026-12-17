# One-time setup for all three Coercion Shield modules (Windows PowerShell)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==> Setting up Coercion Shield workspace..." -ForegroundColor Cyan

# 1. Copy .env.example files if .env is missing
foreach ($dir in @("ai-engine", "backend", "frontend")) {
  $envPath = Join-Path $Root "$dir\.env"
  $examplePath = Join-Path $Root "$dir\.env.example"
  if (-not (Test-Path $envPath) -and (Test-Path $examplePath)) {
    Copy-Item $examplePath $envPath
    Write-Host "Created $dir\.env from .env.example" -ForegroundColor Green
  }
}

# 2. Python AI Engine venv + deps
$AiDir = Join-Path $Root "ai-engine"
$VenvPy = Join-Path $AiDir ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPy)) {
  Write-Host "==> Creating Python virtual environment in ai-engine\.venv..." -ForegroundColor Cyan
  python -m venv (Join-Path $AiDir ".venv")
}
Write-Host "==> Installing AI Engine Python dependencies..." -ForegroundColor Cyan
& $VenvPy -m pip install -r (Join-Path $AiDir "requirements.txt")

# 3. Node.js Backend deps
Write-Host "==> Installing Backend npm dependencies..." -ForegroundColor Cyan
npm --prefix (Join-Path $Root "backend") install

# 4. React PWA Frontend deps
Write-Host "==> Installing Frontend npm dependencies..." -ForegroundColor Cyan
npm --prefix (Join-Path $Root "frontend") install

Write-Host ""
Write-Host "Setup complete! Run .\start-dev.ps1 to launch all 3 services." -ForegroundColor Green
