# Starts the real Flowent sandbox/server locally, pointed at:
# - Local MongoDB (127.0.0.1:27017)
# - Local Redis (127.0.0.1:6379)
# - Active KWOK cluster kubeconfig context (kwok-flowent-scale)
#
# Run from the capstone/ root folder in its own terminal:
#   .\testing\kwok-test\start-sandbox-server.ps1

$ErrorActionPreference = "Stop"

$kwokKubeconfig = Join-Path $env:USERPROFILE ".kwok\clusters\flowent-scale\kubeconfig.yaml"
if (-not $env:KUBECONFIG -and (Test-Path $kwokKubeconfig)) {
    $env:KUBECONFIG = $kwokKubeconfig
}

$ctx = kubectl config current-context
if ($ctx -notlike "kwok-*") {
    Write-Warning "Current kubectl context is '$ctx' (expected 'kwok-flowent-scale')."
    Write-Warning "Set: `$env:KUBECONFIG='$kwokKubeconfig'"
    exit 1
}

$env:MONGO_URI = "mongodb://127.0.0.1:27017/sandbox"
$env:REDIS_URL = "redis://127.0.0.1:6379"
$env:JWT_SECRET = "local-flowent-test-jwt-secret"
$env:AWS_REGION = "ap-south-1"
$env:S3_BUCKET_NAME = "local-dummy-bucket"
$env:AWS_ACCESS_KEY_ID = "local-dummy-access-key"
$env:AWS_SECRET_ACCESS_KEY = "local-dummy-secret-key"

Write-Host "==> Starting sandbox/server against kubectl context '$ctx'..." -ForegroundColor Cyan
Push-Location "sandbox/server"
try {
    node server.js
} finally {
    Pop-Location
}
