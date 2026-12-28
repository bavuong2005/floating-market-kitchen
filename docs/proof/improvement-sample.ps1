param([int]$GamePort = 8912)
. "$PSScriptRoot/check-live-visuals.ps1" -HarnessOnly

function Wait-Sample([string]$Condition) {
    $deadline = [datetime]::UtcNow.AddSeconds(35)
    while ([datetime]::UtcNow -lt $deadline) {
        if (Invoke-Page $Condition) { return }
        Start-Sleep -Milliseconds 100
    }
    throw "Sample timed out: $Condition"
}

try {
    $portFile = Join-Path $profile 'DevToolsActivePort'
    for ($attempt=0; $attempt -lt 80 -and !(Test-Path -LiteralPath $portFile); $attempt++) { Start-Sleep -Milliseconds 75 }
    $port = (Get-Content -LiteralPath $portFile)[0]
    $targets = Invoke-RestMethod "http://127.0.0.1:$port/json/list"
    $tab = $targets | Where-Object type -eq 'page' | Select-Object -First 1
    $socket.ConnectAsync([uri]$tab.webSocketDebuggerUrl,[Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width=1280; height=720; deviceScaleFactor=1; mobile=$false } | Out-Null
    Send-CDP 'Emulation.setFocusEmulationEnabled' @{ enabled=$true } | Out-Null
    Send-CDP 'Page.navigate' @{ url="http://127.0.0.1:$GamePort/" } | Out-Null
    Wait-Page 'typeof snap !== "undefined" && !!snap'
    Start-Game
    Wait-Page 'PixelArt.has("upgrade_cooler") && PixelArt.has("vy_carry_south_1")'
    Wait-Sample 'snap.customers.some(c => c.guest_id === "bay")'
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
    Send-Key 'e' 'KeyE'
    Press-GameButton 'cook:ca_loc_nuong_trui'
    Move-Player 5 8
    Send-Key 'e' 'KeyE'
    Press-GameButton 'cook:goi_bong_sung'
    Move-Player 2 8
    Wait-Sample 'snap.service_action?.kind === "turn_fish"'
    Send-Key 'e' 'KeyE'
    Wait-Sample 'snap.stoves[0].dish?.flipped'
    Wait-Sample 'snap.stoves[0].state === "ready"'
    Send-Key 'e' 'KeyE'
    Wait-Sample '!!snap.hand'
    Move-Player 9 2
    Send-Key 'e' 'KeyE'
    Wait-Sample 'snap.customers.some(c => c.guest_id === "bay" && c.state === "eating")'
    Wait-Sample 'snap.customers.some(c => c.guest_id === "sau")'
    $png = Send-CDP 'Page.captureScreenshot' @{ format='png'; captureBeyondViewport=$false }
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'improvement/phase-4/quan.png'), [Convert]::FromBase64String($png.data))
    Wait-Sample 'snap.tables.some(t=>t.id==="T1" && t.dirty)'
    Send-Key 'e' 'KeyE'
    Wait-Sample '!snap.tables.find(t=>t.id==="T1").dirty'
    $video = Invoke-Page 'finishVisionSample()'
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'improvement/phase-4/quan.webm'), [Convert]::FromBase64String($video))
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width=1024; height=576; deviceScaleFactor=1; mobile=$false } | Out-Null
    Wait-Page 'innerWidth === 1024'
    $png = Send-CDP 'Page.captureScreenshot' @{ format='png'; captureBeyondViewport=$false }
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'improvement/phase-4/quan-1024.png'), [Convert]::FromBase64String($png.data))
    "PASS: upgraded B1, one successful flip, served Chú Bảy, Dì Sáu arrived, visible cooler; captured video and audio."
} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -InputObject $browser }
}
