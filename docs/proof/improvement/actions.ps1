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
    Send-CDP 'Page.navigate' @{url="http://127.0.0.1:8916/"} | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap'
    Start-Game
    Wait-Page 'snap.events.some(e=>e.name==="monster_hit")'
    Send-Key 'Escape' 'Escape' 30
    Wait-Page 'snap.paused'
    Send-Key 'Escape' 'Escape' 30
    Wait-Page '!snap.paused'
    Send-Key ' ' 'Space' 30
    Wait-Page 'snap.events.some(e=>e.name==="catch_missed")'
    Send-Key 'c' 'KeyC'
    Send-Key 'v' 'KeyV'
    Wait-Page 'audioSettings'
    Send-Key 'Escape' 'Escape'
    $peak=Read-AudioPeak 'effects' 'fireSfxNamed("dish_ready")'
    if($peak -le 0){throw "Audio bus has no signal"}
    @{damage='pass';pause='pass';miss='pass';audioPeak=$peak} | ConvertTo-Json | Set-Content "$PSScriptRoot/phase-1/live-actions.json"
    Send-CDP 'Page.navigate' @{url="http://127.0.0.1:8912/"} | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap'
    Start-Game
    Send-Key 'e' 'KeyE'
    Wait-Page '!!cookPicker'
    Send-Key 'ArrowRight' 'ArrowRight'
    Send-Key 'Enter' 'Enter'
    Wait-Page 'snap.stoves.some(s=>s.state==="cooking")'
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{width=1024;height=576;deviceScaleFactor=2;mobile=$false} | Out-Null
    Wait-Page 'innerWidth===1024 && devicePixelRatio===2'
    $png=Send-CDP 'Page.captureScreenshot' @{format='png'}
    [IO.File]::WriteAllBytes("$PSScriptRoot/phase-2/dpr2.png",[Convert]::FromBase64String($png.data))
    @{keyboardCook='pass';dpr=2} | ConvertTo-Json | Set-Content "$PSScriptRoot/phase-2/live-actions.json"

} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}

