# Builds local Flowent images with `:local` tags for testing/hpa-test.
# Run from the capstone/ root folder:
#   .\testing\shared\build-local-images.ps1
# If using k3d or minikube, pass -ClusterType k3d or -ClusterType minikube to auto-import images.

param(
    [ValidateSet("docker-desktop", "k3d", "minikube", "kind")]
    [string]$ClusterType = "docker-desktop",
    [string]$ClusterName = "flowent-hpa"
)

$ErrorActionPreference = "Stop"

$services = @(
    @{ Name = "flowent-auth:local";    Context = "auth" },
    @{ Name = "flowent-sandbox:local"; Context = "sandbox/server" },
    @{ Name = "flowent-router:local";  Context = "sandbox/router" },
    @{ Name = "flowent-ai:local";      Context = "ai-orchestration" }
)

foreach ($svc in $services) {
    Write-Host "==> Building $($svc.Name) from $($svc.Context)..." -ForegroundColor Cyan
    docker build -t $svc.Name -f "$($svc.Context)/dockerfile" $svc.Context
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to build $($svc.Name)"
    }
}

if ($ClusterType -eq "k3d") {
    Write-Host "==> Importing images into k3d cluster '$ClusterName'..." -ForegroundColor Yellow
    k3d image import ($services | ForEach-Object { $_.Name }) -c $ClusterName
} elseif ($ClusterType -eq "kind") {
    foreach ($svc in $services) {
        Write-Host "==> Loading $($svc.Name) into kind cluster '$ClusterName'..." -ForegroundColor Yellow
        kind load docker-image $svc.Name --name $ClusterName
    }
} elseif ($ClusterType -eq "minikube") {
    foreach ($svc in $services) {
        Write-Host "==> Loading $($svc.Name) into minikube..." -ForegroundColor Yellow
        minikube image load $svc.Name
    }
}

Write-Host "Done! Local images ready for testing/hpa-test." -ForegroundColor Green
