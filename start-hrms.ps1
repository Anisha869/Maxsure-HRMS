$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting PostgreSQL & Redis via Docker..." -ForegroundColor Cyan
Set-Location $Root
docker compose up -d

Write-Host "Launching Backend API (port 4000) in a new window..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\apps\api'; npm run start:dev"

Write-Host "Launching Frontend Web (port 3000) in a new window..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\apps\web'; npm run dev"

Write-Host "`nAll services starting!" -ForegroundColor Yellow
Write-Host "  App:     http://localhost:3000/login"
Write-Host "  API:     http://localhost:4000/api/v1/health"
Write-Host "  Swagger: http://localhost:4000/api/docs"
