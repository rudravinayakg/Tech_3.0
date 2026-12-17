# Launches AI Engine (:8000), Node Backend (:5000), and React PWA (:5173) together on Windows.
# Press Ctrl+C in this window to stop all three services cleanly.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

$VenvPy = Join-Path $Root "ai-engine\.venv\Scripts\python.exe"
if (-not (Test-Path $VenvPy)) {
  Write-Host "ai-engine\.venv not found. Running setup.ps1 first..." -ForegroundColor Yellow
  & (Join-Path $Root "setup.ps1")
}

# Ensure .env files exist before starting
foreach ($dir in @("ai-engine", "backend", "frontend")) {
  $envPath = Join-Path $Root "$dir\.env"
  $examplePath = Join-Path $Root "$dir\.env.example"
  if (-not (Test-Path $envPath) -and (Test-Path $examplePath)) {
    Copy-Item $examplePath $envPath
  }
}

Write-Host "Starting Coercion Shield Services..." -ForegroundColor Cyan
Write-Host "  AI Engine : http://localhost:8000/ai/health" -ForegroundColor Gray
Write-Host "  Backend   : http://localhost:5000/api/health" -ForegroundColor Gray
Write-Host "  Frontend  : http://localhost:5173" -ForegroundColor Gray
Write-Host ""

$aiProc = Start-Process -FilePath $VenvPy `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000" `
  -WorkingDirectory (Join-Path $Root "ai-engine") `
  -PassThru -NoNewWindow

$beProc = Start-Process -FilePath "node" `
  -ArgumentList "src/server.js" `
  -WorkingDirectory (Join-Path $Root "backend") `
  -PassThru -NoNewWindow

$feProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "npm run dev" `
  -WorkingDirectory (Join-Path $Root "frontend") `
  -PassThru -NoNewWindow

try {
  while (-not $aiProc.HasExited -and -not $beProc.HasExited -and -not $feProc.HasExited) {
    Start-Sleep -Seconds 1
  }
  Write-Host "One of the services exited. Stopping remaining services..." -ForegroundColor Yellow
} finally {
  foreach ($p in @($feProc, $beProc, $aiProc)) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Host "All Coercion Shield services stopped." -ForegroundColor Cyan
}
