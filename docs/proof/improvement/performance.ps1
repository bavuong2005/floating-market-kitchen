param([string]$Stage='phase-5')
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
        Send-CDP 'Page.navigate' @{url="http://127.0.0.1:$($scene.port)/?debug=1"} | Out-Null
        Wait-Page 'typeof snap !== "undefined" && !!snap && PixelArt.has("vy_idle")'
        Send-CDP 'Page.bringToFront' @{} | Out-Null
        Start-Game
        Start-Sleep -Milliseconds 500
        Start-Sleep -Seconds 10
        Invoke-Page 'Object.values(frameMetrics).forEach(a=>a.length=0)' | Out-Null
        for($sample=0;$sample -lt 6;$sample++){ Start-Sleep -Seconds 10; Invoke-Page '!!snap' | Out-Null }
        $timings = Invoke-Page '(()=>{const r={};for(const [k,v] of Object.entries(frameMetrics)){const s=[...v].sort((a,b)=>a-b);r[k]={n:s.length,p50:s[Math.floor(s.length*.5)],p95:s[Math.floor(s.length*.95)]};}return {...r,particles:particles.length,limit:presentation.particles.limit,dpr:devicePixelRatio};})()'
        $timings | ConvertTo-Json -Depth 6 | Set-Content "$PSScriptRoot/$Stage/$($scene.name)-performance.json"

    }
} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}

