# 一键部署到 Railway / Render：创建仅含本机器人代码的 GitHub 仓库并推送
# 使用：在 feishu-epm-bot 目录下执行 .\deploy-paas.ps1
$ErrorActionPreference = "Stop"
$BotDir = $PSScriptRoot
$DeployDir = Join-Path (Split-Path $BotDir -Parent) "feishu-epm-bot-deploy"
$RepoName = "feishu-epm-bot"

Write-Host "== 准备部署目录 ==" -ForegroundColor Cyan
if (Test-Path $DeployDir) {
    Remove-Item $DeployDir -Recurse -Force
}
New-Item -ItemType Directory -Path $DeployDir | Out-Null

$exclude = @("node_modules", ".env", ".git", "*.log")
Get-ChildItem $BotDir -Force | Where-Object {
    $name = $_.Name
    $skip = $false
    foreach ($e in $exclude) {
        if ($e -like "*.*") { if ($name -like $e) { $skip = $true; break } }
        elseif ($name -eq $e) { $skip = $true; break }
    }
    -not $skip
} | ForEach-Object {
    $dest = Join-Path $DeployDir $_.Name
    if ($_.PSIsContainer) { Copy-Item $_.FullName $dest -Recurse -Force }
    else { Copy-Item $_.FullName $dest -Force }
}
Write-Host "已复制到: $DeployDir" -ForegroundColor Green

Push-Location $DeployDir
try {
    if (Test-Path .git) { Remove-Item .git -Recurse -Force }
    git init
    git add -A
    git commit -m "Deploy feishu-epm-bot to PaaS" 2>$null
    if (-not $?) { git commit -m "Deploy feishu-epm-bot to PaaS" }

    Write-Host "`n== 创建 GitHub 仓库并推送 ==" -ForegroundColor Cyan
    $gh = Get-Command gh -ErrorAction SilentlyContinue
    if ($gh) {
        $login = gh auth status 2>&1
        if ($LASTEXITCODE -eq 0) {
            gh repo create $RepoName --public --source=. --remote=origin --push
            if ($LASTEXITCODE -eq 0) {
                $repoUrl = (gh repo view $RepoName --json url -q .url)
                Write-Host "`n仓库已创建并推送: $repoUrl" -ForegroundColor Green
                Write-Host "`n--- 下一步（二选一）---" -ForegroundColor Yellow
                Write-Host "Railway: 打开 https://railway.app -> New Project -> Deploy from GitHub -> 选择 $RepoName -> 在 Variables 里填 FEISHU_APP_ID、FEISHU_APP_SECRET、OPENAI_API_KEY -> Deploy。飞书回调填: https://你的服务.up.railway.app/webhook/event"
                Write-Host "Render:  打开 https://dashboard.render.com -> New + -> Web Service -> 连接 $repoUrl -> 在 Environment 里填上述变量 -> Create Web Service。飞书回调填: https://你的服务.onrender.com/webhook/event"
                exit 0
            }
        }
    }
    Write-Host "未检测到已登录的 GitHub CLI (gh)，请手动完成以下步骤：" -ForegroundColor Yellow
    Write-Host "1. 在 GitHub 新建仓库: $RepoName (Public)"
    Write-Host "2. 在本机执行："
    Write-Host "   cd `"$DeployDir`""
    Write-Host "   git remote add origin https://github.com/你的用户名/$RepoName.git"
    Write-Host "   git branch -M main"
    Write-Host "   git push -u origin main"
    Write-Host "3. 打开 https://railway.app 或 https://render.com ，从 GitHub 导入该仓库并配置环境变量，部署后把生成的 HTTPS 地址填到飞书事件订阅（请求地址 = 该地址/webhook/event）"
} finally {
    Pop-Location
}
