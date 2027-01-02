# Lowers TTL of all `sandbox:*` keys in the KWOK Redis container to trigger
# Flowent's real `__keyevent@0__:expired` cleanup WITHOUT modifying app code.
#
# Run from the capstone/ root folder:
#   .\testing\kwok-test\expire-all-sandboxes.ps1

param(
    [int]$TtlSeconds = 15,
    [string]$Container = "flowent-kwok-redis"
)

$ErrorActionPreference = "Stop"

Write-Host "==> Fetching sandbox:* keys from '$Container'..." -ForegroundColor Cyan
$keys = docker exec $Container redis-cli --scan --pattern "sandbox:*"
if (-not $keys) {
    Write-Host "No sandbox:* keys found in Redis." -ForegroundColor Yellow
    exit 0
}

$keyList = $keys -split "`r?`n" | Where-Object { $_.Trim() -ne "" }
Write-Host "==> Setting TTL=${TtlSeconds}s on $($keyList.Count) keys..." -ForegroundColor Cyan

# Pipe EXPIRE commands in one batch for speed
$cmds = $keyList | ForEach-Object { "EXPIRE $_ $TtlSeconds" }
$cmds -join "`n" | docker exec -i $Container redis-cli --pipe | Out-Null

Write-Host "Done! Wait ~$($TtlSeconds + 10)s and verify with:" -ForegroundColor Green
Write-Host "  (kubectl get pods --no-headers | Select-String 'sandbox-pod').Count"
Write-Host "  (kubectl get svc --no-headers | Select-String 'sandbox-service-').Count"
