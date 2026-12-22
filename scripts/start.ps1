$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

docker compose --project-directory $ProjectRoot -f (Join-Path $ProjectRoot "docker-compose.yml") up -d --build --wait
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
