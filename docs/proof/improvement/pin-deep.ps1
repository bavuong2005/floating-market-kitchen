param([string]$Stage='baseline')
. "$PSScriptRoot/../check-live-visuals.ps1" -HarnessOnly
try {
    $portFile = Join-Path $profile 'DevToolsActivePort'
    for ($i=0; $i -lt 80 -and !(Test-Path $portFile); $i++) { Start-Sleep -Milliseconds 75 }
    $port = (Get-Content $portFile)[0]
    $targets = Invoke-RestMethod "http://127.0.0.1:$port/json/list"
    $tab = $targets | Where-Object type -eq 'page' | Select-Object -First 1
    $socket.ConnectAsync([uri]$tab.webSocketDebuggerUrl,[Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{width=1280;height=720;deviceScaleFactor=1;mobile=$false} | Out-Null
    Send-CDP 'Emulation.setFocusEmulationEnabled' @{enabled=$true} | Out-Null
    Send-CDP 'Page.navigate' @{url="http://127.0.0.1:8917/"} | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap'
    Press-GameButton 'play'
    Wait-Page 'uiScreen==="dayDialogue"'
    Send-Key 'Escape' 'Escape' 30
    Wait-Page 'uiScreen==="dayIntro"'
    Press-GameButton 'pinDish'
    Wait-Page '!!pinnedDish'
    Press-GameButton 'route_deep'
    Wait-Page 'selectedRoute==="deep"'
    $png=Send-CDP 'Page.captureScreenshot' @{format='png'}
    [IO.File]::WriteAllBytes("$PSScriptRoot/phase-3/pinned-deep.png",[Convert]::FromBase64String($png.data))
    Send-Key 'Enter' 'Enter'
    Wait-Page 'uiScreen==="play" && snap.started'
    Send-Key ' ' 'Space' 30
    Wait-Page 'snap.events.some(e=>e.name==="fish_caught")'
    Invoke-Page 'JSON.stringify({route:snap.route,pinned:pinnedDish,hold:snap.hold})' | Set-Content "$PSScriptRoot/phase-3/deep-live.json"

} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}

