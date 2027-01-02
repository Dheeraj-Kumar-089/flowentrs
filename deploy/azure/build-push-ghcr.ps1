<#
.SYNOPSIS
  Builds and pushes Flowent amd64 container images to GitHub Container Registry (ghcr.io) - $0 cost.
  Keeps portfolio/build-push.ps1 (AWS ECR) completely untouched.

.PREREQUISITES
  1. Create a GitHub Personal Access Token (classic) with `write:packages` scope.
  2. Login once:
     $env:GHCR_TOKEN | docker login ghcr.io -u <YOUR_GITHUB_USERNAME> --password-stdin

.USAGE
  .\deploy\azure\build-push-ghcr.ps1 -GitHubUser "your-github-username" -Tag "v1"
#>

param(
    [Parameter(Mandatory = $true)]
    [string]$GitHubUser,
    [string]$Tag = "v1"
)

$ErrorActionPreference = "Stop"
$owner = $GitHubUser.ToLower()
$prefix = "ghcr.io/$owner/flowent"

$images = @(
    @{ Name = "auth";             Context = "auth" },
    @{ Name = "sandbox";          Context = "sandbox/server" },
    @{ Name = "router";           Context = "sandbox/router" },
    @{ Name = "ai-orchestration"; Context = "ai-orchestration" },
    @{ Name = "agent";            Context = "sandbox/agent" },
    @{ Name = "sync-agent";       Context = "sandbox/sync-agent" },
    @{ Name = "template";         Context = "sandbox/template" }
)

foreach ($img in $images) {
    $fullTag = "$prefix/$($img.Name):$Tag"
    Write-Host "==> Building $fullTag (linux/amd64)..." -ForegroundColor Cyan
    docker build --platform linux/amd64 -t $fullTag -f "$($img.Context)/dockerfile" $img.Context
    if ($LASTEXITCODE -ne 0) { throw "Build failed for $fullTag" }

    $pushed = $false
    for ($try = 1; $try -le 3; $try++) {
        Write-Host "==> Pushing $fullTag (attempt $try/3)..." -ForegroundColor Yellow
        docker push $fullTag
        if ($LASTEXITCODE -eq 0) {
            $pushed = $true
            break
        }
        Write-Host "    Push failed (retrying in 5s - GHCR occasionally returns transient 'denied' on new packages)..." -ForegroundColor DarkYellow
        Start-Sleep -Seconds 5
    }
    if (-not $pushed) { throw "Push failed for $fullTag after 3 attempts" }
}

Write-Host "`nAll 7 images pushed to $prefix/*:$Tag!" -ForegroundColor Green
Write-Host "Reminder: Make the packages Public on GitHub -> Packages (or add an imagePullSecret in k3s)." -ForegroundColor Gray
