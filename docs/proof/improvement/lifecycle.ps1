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
    Send-CDP 'Page.navigate' @{url="http://127.0.0.1:8911/"} | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap'
    Start-Game
    Invoke-Page '(()=>{window.qaVoices=new Set();const make=audioCtx.createOscillator.bind(audioCtx);audioCtx.createOscillator=()=>{const o=make();qaVoices.add(o);o.addEventListener("ended",()=>qaVoices.delete(o),{once:true});return o;};return true;})()' | Out-Null
    for($i=0;$i -lt 10;$i++){
        Send-Key 'Escape' 'Escape' 30
        Wait-Page 'snap.paused'
        Send-Key 'Escape' 'Escape' 30
        Wait-Page '!snap.paused'
        Send-Key 'm' 'KeyM' 30
        Send-Key 'm' 'KeyM' 30
    }
    if(Invoke-Page 'soundOn'){Send-Key 'm' 'KeyM' 30}
    Start-Sleep -Milliseconds 1000
    $count=Invoke-Page 'qaVoices.size'
    if($count -ne 0){throw "Oscillators still active after mute: $count"}
    @{cycles=10;remainingNewVoices=$count;muted=$true} | ConvertTo-Json | Set-Content "$PSScriptRoot/phase-5/voice-lifecycle.json"

} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}

