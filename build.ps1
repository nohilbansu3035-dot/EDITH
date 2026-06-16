#!/usr/bin/env pwsh
# ================================================================
#  EDITH — Windows Desktop Build Script
#  Converts web app into a native Windows .exe installer
#  Usage: .\build.ps1
#  Output: desktop\release\EDITH Setup 1.0.0.exe
# ================================================================

$ErrorActionPreference = "Stop"
$ROOT     = Split-Path -Parent $MyInvocation.MyCommand.Path
$BACKEND  = Join-Path $ROOT "backend"
$FRONTEND = Join-Path $ROOT "frontend"
$DESKTOP  = Join-Path $ROOT "desktop"
$PATCHES  = Join-Path $ROOT "backend-sqlite-patches"
$FPATCHES = Join-Path $ROOT "frontend-patch"

function Write-Step { param($n,$t); Write-Host ""; Write-Host "[$n] $t" -ForegroundColor Cyan; Write-Host ("─"*62) -ForegroundColor DarkGray }
function Write-OK   { param($t); Write-Host "  ✅ $t" -ForegroundColor Green  }
function Write-WARN { param($t); Write-Host "  ⚠️  $t" -ForegroundColor Yellow }
function Write-ERR  { param($t); Write-Host "  ❌ $t" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════╗" -ForegroundColor Magenta
Write-Host "║     EDITH Desktop — Windows Installer Builder      ║" -ForegroundColor Magenta
Write-Host "╚════════════════════════════════════════════════════╝" -ForegroundColor Magenta

Write-Step "0" "Pre-flight checks"
try { $nv = node --version; Write-OK "Node.js $nv" } catch { Write-ERR "Node.js not found — https://nodejs.org" }
if (-not (Test-Path $PATCHES))  { Write-ERR "backend-sqlite-patches/ not found" }
if (-not (Test-Path $BACKEND))  { Write-ERR "backend/ not found" }
if (-not (Test-Path $FRONTEND)) { Write-ERR "frontend/ not found" }
if (-not (Test-Path $DESKTOP))  { Write-ERR "desktop/ not found" }

Write-Step "1" "Applying SQLite patches to backend"

$patches = @(
  ,@("config\database.ts",                       "src\config\database.ts")
  ,@("config\redis.ts",                           "src\config\redis.ts")
  ,@("config\env.ts",                             "src\config\env.ts")
  ,@("config\constants.ts",                       "src\config\constants.ts")
  ,@("db\schema\index.ts",                        "src\db\schema\index.ts")
  ,@("db\migrate.ts",                             "src\db\migrate.ts")
  ,@("db\client.ts",                              "src\db\client.ts")
  ,@("queues\inMemoryQueue.ts",                   "src\queues\inMemoryQueue.ts")
  ,@("queues\scheduler.ts",                       "src\queues\scheduler.ts")
  ,@("queues\workers.ts",                         "src\queues\workers.ts")
  ,@("controllers\healthController.ts",           "src\controllers\healthController.ts")
  ,@("controllers\dashboardController.ts",        "src\controllers\dashboardController.ts")
  ,@("controllers\analyticsController.ts",        "src\controllers\analyticsController.ts")
  ,@("controllers\agentsController.ts",           "src\controllers\agentsController.ts")
  ,@("controllers\marketplaceController.ts",      "src\controllers\marketplaceController.ts")
  ,@("controllers\authController.ts",             "src\controllers\authController.ts")
  ,@("controllers\chatController.ts",             "src\controllers\chatController.ts")
  ,@("controllers\referralsController.ts",        "src\controllers\referralsController.ts")
  ,@("services\storage\StorageService.ts",        "src\services\storage\StorageService.ts")
  ,@("services\storage\FileManager.ts",           "src\services\storage\FileManager.ts")
  ,@("services\payment\PaymentService.ts",        "src\services\payment\PaymentService.ts")
  ,@("services\payment\InvoiceService.ts",        "src\services\payment\InvoiceService.ts")
  ,@("services\payment\PayoutTracker.ts",         "src\services\payment\PayoutTracker.ts")
  ,@("services\freelance\JobDiscoveryService.ts", "src\services\freelance\JobDiscoveryService.ts")
  ,@("services\dropshipping\AnalyticsService.ts", "src\services\dropshipping\AnalyticsService.ts")
  ,@("services\chat\ContextManager.ts",           "src\services\chat\ContextManager.ts")
  ,@("services\intelligence\CrossLearningService.ts","src\services\intelligence\CrossLearningService.ts")
  ,@("services\notification\NotificationService.ts","src\services\notification\NotificationService.ts")
  ,@("index.ts",                                  "src\index.ts")
  ,@("package.json",                              "package.json")
  ,@("drizzle.config.ts",                         "drizzle.config.ts")
  ,@("tsconfig.json",                             "tsconfig.json")
)

foreach ($p in $patches) {
  $src = Join-Path $PATCHES $p[0]; $dst = Join-Path $BACKEND $p[1]
  $dir = Split-Path $dst
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  if (Test-Path $src) { Copy-Item -Path $src -Destination $dst -Force; Write-OK $p[1] }
  else { Write-WARN "Not found: $($p[0])" }
}

# Remove old BullMQ files
@("src\queues\workers","src\queues\producers") | ForEach-Object {
  $d = Join-Path $BACKEND $_
  if (Test-Path $d) { Remove-Item $d -Recurse -Force; Write-OK "Removed $_" }
}

Write-Step "2" "Backend: npm install (SQLite edition)"
Set-Location $BACKEND
npm install --prefer-offline 2>&1 | Select-String "added|error" | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
if ($LASTEXITCODE -ne 0) { Write-ERR "Backend npm install failed" }
Write-OK "Backend dependencies installed"

Write-Step "3" "Backend: TypeScript compile"
npx tsc --project tsconfig.json 2>&1 | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
if (-not (Test-Path (Join-Path $BACKEND "dist\index.js"))) {
  Write-WARN "Trying with --noEmitOnError false..."
  npx tsc --project tsconfig.json --noEmitOnError false 2>&1 | Out-Null
  if (-not (Test-Path (Join-Path $BACKEND "dist\index.js"))) { Write-ERR "Backend compile failed" }
}
Write-OK "Backend compiled → backend/dist/"
Set-Location $ROOT

Write-Step "4" "Frontend: apply desktop patches"
if (Test-Path (Join-Path $FPATCHES "api.desktop.ts")) {
  Copy-Item (Join-Path $FPATCHES "api.desktop.ts")          (Join-Path $FRONTEND "src\lib\api.ts")  -Force
  Write-OK "api.desktop.ts applied"
}
if (Test-Path (Join-Path $FPATCHES "vite.config.desktop.ts")) {
  Copy-Item (Join-Path $FPATCHES "vite.config.desktop.ts")  (Join-Path $FRONTEND "vite.config.ts")  -Force
  Write-OK "vite.config.desktop.ts applied"
}

Write-Step "5" "Frontend: build"
Set-Location $FRONTEND
if (-not (Test-Path "node_modules")) {
  npm install --prefer-offline 2>&1 | Select-String "added|error" | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
}
npm run build 2>&1 | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
if (-not (Test-Path (Join-Path $FRONTEND "dist\index.html"))) { Write-ERR "Frontend build failed" }
Write-OK "Frontend built → frontend/dist/"
Set-Location $ROOT

Write-Step "6" "Icon check"
$iconPath  = Join-Path $DESKTOP "assets\icon.ico"
$assetsDir = Join-Path $DESKTOP "assets"
if (-not (Test-Path $assetsDir)) { New-Item -ItemType Directory $assetsDir -Force | Out-Null }
if (-not (Test-Path $iconPath)) {
  [byte[]]$ico = (0,0,1,0,1,0,16,16,0,0,1,0,32,0,104,4,0,0,22,0,0,0,40,0,0,0,16,0,0,0,32,0,0,0,1,0,32,0,0,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0)
  for($i=0;$i-lt256;$i++){$ico+=[byte[]](99,102,241,255)}
  for($i=0;$i-lt64; $i++){$ico+=[byte[]](0,0,0,0)}
  [System.IO.File]::WriteAllBytes($iconPath,$ico)
  Write-WARN "Placeholder icon created — replace desktop\assets\icon.ico with your own 256×256 .ico"
} else { Write-OK "Icon found" }

Write-Step "7" "Electron: install + prepare .env"
Set-Location $DESKTOP
$rootEnv = Join-Path $ROOT ".env"; $desktopEnv = Join-Path $DESKTOP ".env"
if (Test-Path $rootEnv) { Copy-Item $rootEnv $desktopEnv -Force; Write-OK "Copied .env" }
elseif (-not (Test-Path $desktopEnv)) {
  "PORT=3001`nNODE_ENV=production`nAPI_KEY=edith-desktop-key`nOPENROUTER_API_KEY=PASTE_YOUR_KEY_HERE`nDEFAULT_MODEL=deepseek/deepseek-chat`n" | Out-File $desktopEnv -Encoding UTF8
  Write-WARN "Created template .env — edit desktop\.env and add your OPENROUTER_API_KEY"
}
npm install --prefer-offline 2>&1 | Select-String "added|error" | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
Write-OK "Electron installed"

Write-Step "8" "Rebuild better-sqlite3 for Electron"
try {
  $ev = (Get-Content (Join-Path $DESKTOP "node_modules\electron\package.json") -Raw | ConvertFrom-Json).version
  Set-Location $BACKEND
  $env:npm_config_target="$ev"; $env:npm_config_arch="x64"
  $env:npm_config_runtime="electron"; $env:npm_config_disturl="https://electronjs.org/headers"
  $env:npm_config_build_from_source="true"
  npm rebuild better-sqlite3 2>&1 | Select-String "rebuilt|error" | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
  Write-OK "better-sqlite3 rebuilt for Electron $ev"
  Set-Location $DESKTOP
} catch { Write-WARN "Rebuild skipped — pre-built binary will be tried"; Set-Location $DESKTOP }

Write-Step "9" "Packaging NSIS installer..."
npm run dist 2>&1 | ForEach-Object {
  if ($_ -match "ERR!|error") { Write-Host "  $_" -ForegroundColor Red }
  elseif ($_ -match "•|✔|wrote") { Write-Host "  $_" -ForegroundColor Green }
  else { Write-Host "  $_" -ForegroundColor DarkGray }
}
if ($LASTEXITCODE -ne 0) { Write-ERR "Packaging failed — check output above" }

Set-Location $ROOT
$exes = Get-ChildItem (Join-Path $DESKTOP "release") -Filter "*.exe" -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike "*.blockmap" }

Write-Host ""
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Green
Write-Host "  🎉  BUILD COMPLETE!" -ForegroundColor Green
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Green
foreach ($e in $exes) { Write-Host "  📦 $($e.Name) ($([math]::Round($e.Length/1MB,1)) MB)" -ForegroundColor White; Write-Host "     $($e.FullName)" -ForegroundColor DarkGray }
Write-Host ""
Write-Host "  After install: edit .env → set OPENROUTER_API_KEY" -ForegroundColor Cyan
Write-Host "  Free key: https://openrouter.ai" -ForegroundColor Yellow
Write-Host ""
