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
    foreach ($scene in @(@{name='river';port=8911},@{name='quan';port=8912})) {
        Send-CDP 'Page.navigate' @{url="http://127.0.0.1:$($scene.port)/"} | Out-Null
        Wait-Page 'typeof snap !== "undefined" && !!snap && PixelArt.has("vy_idle")'
        Start-Game
        Start-Sleep -Milliseconds 500
        $png = Send-CDP 'Page.captureScreenshot' @{format='png'}
        [IO.File]::WriteAllBytes("$PSScriptRoot/$Stage/$($scene.name).png",[Convert]::FromBase64String($png.data))
        $timings = Invoke-Page '(async()=>{const a=[];let last=performance.now();for(let i=0;i<180;i++){await new Promise(requestAnimationFrame);const n=performance.now();a.push(n-last);last=n;}a.sort((a,b)=>a-b);return {p50:a[90],p95:a[171],dpr:devicePixelRatio};})()'
        $timings | ConvertTo-Json | Set-Content "$PSScriptRoot/$Stage/$($scene.name)-frames.json"
    }
} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}

