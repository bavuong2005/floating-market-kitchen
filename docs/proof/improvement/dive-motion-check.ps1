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
    Send-CDP 'Page.navigate' @{url="http://127.0.0.1:19347/"} | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap && PixelArt.has("vy_idle")'
    Start-Game
    Invoke-Page @'
(() => {
  const target = audioCtx.createMediaStreamDestination();
  const buses = Object.values(audioBus);
  buses.forEach(bus => bus.connect(target));
  const canvasStream = document.getElementById("c").captureStream(30);
  const combined = new MediaStream([...canvasStream.getVideoTracks(), ...target.stream.getAudioTracks()]);
  const recorder = new MediaRecorder(combined, {mimeType: "video/webm"});
  const parts = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  window.finishVisionSample = () => new Promise(resolve => {
    recorder.onstop = () => {
      buses.forEach(bus => bus.disconnect(target));
      combined.getTracks().forEach(track => track.stop());
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(new Blob(parts,{type:"video/webm"}));
    };
    recorder.stop();
  });
  recorder.start();
  return true;
})()
'@ | Out-Null
    $before=Invoke-Page 'snap.hold.length'
    Send-Key ' ' 'Space'
    Wait-Page 'snap.events.some(e=>e.name==="fish_caught")'
    Send-Key 's' 'KeyS' 800
    Send-Key 'd' 'KeyD' 800
    Send-Key 'a' 'KeyA' 900
    $png=Send-CDP 'Page.captureScreenshot' @{format='png'}
    [IO.File]::WriteAllBytes("$PSScriptRoot/dive-motion/river.png",[Convert]::FromBase64String($png.data))
    $video=Invoke-Page 'finishVisionSample()'
    [IO.File]::WriteAllBytes("$PSScriptRoot/dive-motion/river.webm",[Convert]::FromBase64String($video))
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{width=1024;height=576;deviceScaleFactor=1;mobile=$false} | Out-Null
    Start-Sleep -Milliseconds 300
    $png=Send-CDP 'Page.captureScreenshot' @{format='png'}
    [IO.File]::WriteAllBytes("$PSScriptRoot/dive-motion/river-1024.png",[Convert]::FromBase64String($png.data))
    Invoke-Page 'JSON.stringify({hold:snap.hold,events:snap.events})' | Set-Content "$PSScriptRoot/dive-motion/river-events.json"

} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -Id $browser.Id -Force }
}


