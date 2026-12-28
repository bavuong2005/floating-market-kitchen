param(
    [string]$Edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    [int]$GatherPort = 8881,
    [int]$QuanPort = 8882,
    [int]$CampaignPort = 0,
    [int]$PracticePort = 0,
    [switch]$SkipVisuals,
    [switch]$HarnessOnly
)

$ErrorActionPreference = 'Stop'
$profile = Join-Path ([IO.Path]::GetTempPath()) ('chonoi-visual-' + [guid]::NewGuid())
$browser = Start-Process -FilePath $Edge -ArgumentList @(
    '--headless=new', '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=user-gesture-required',
    '--remote-debugging-port=0', "`"--user-data-dir=$profile`"", 'about:blank'
) -WindowStyle Hidden -PassThru
$socket = [Net.WebSockets.ClientWebSocket]::new()
$id = 0

function Send-CDP([string]$Method, [hashtable]$Params = @{}) {
    $script:id++
    $messageId = $script:id
    $data = [Text.Encoding]::UTF8.GetBytes((@{ id = $messageId; method = $Method; params = $Params } | ConvertTo-Json -Depth 12 -Compress))
    $token = [Threading.CancellationTokenSource]::new(40000)
    try {
        $socket.SendAsync([ArraySegment[byte]]::new($data), [Net.WebSockets.WebSocketMessageType]::Text, $true, $token.Token).GetAwaiter().GetResult() | Out-Null
        $buffer = [byte[]]::new(65536)
        do {
            $stream = [IO.MemoryStream]::new()
            try {
                do {
                    $frame = $socket.ReceiveAsync([ArraySegment[byte]]::new($buffer), $token.Token).GetAwaiter().GetResult()
                    if ($frame.MessageType -eq [Net.WebSockets.WebSocketMessageType]::Close) { throw 'CDP connection closed' }
                    $stream.Write($buffer, 0, $frame.Count)
                } until ($frame.EndOfMessage)
                $reply = [Text.Encoding]::UTF8.GetString($stream.ToArray()) | ConvertFrom-Json
            } finally { $stream.Dispose() }
        } until ($reply.id -eq $messageId)
        if ($reply.error) { throw ($reply.error | ConvertTo-Json -Compress) }
        return $reply.result
    } finally { $token.Dispose() }
}

function Invoke-Page([string]$Expression) {
    $reply = Send-CDP 'Runtime.evaluate' @{ expression = $Expression; returnByValue = $true; awaitPromise = $true }
    if ($reply.exceptionDetails) { throw ($reply.exceptionDetails | ConvertTo-Json -Depth 8 -Compress) }
    return $reply.result.value
}

function Wait-Page([string]$Condition) {
    for ($attempt = 0; $attempt -lt 80; $attempt++) {
        if (Invoke-Page $Condition) { return }
        Start-Sleep -Milliseconds 50
    }
    throw "Timed out: $Condition"
}

function Press-GameButton([string]$ButtonId) {
    Wait-Page "typeof buttons !== 'undefined' && buttons.some(b => b.id === '$ButtonId') && !!snap"
    $button = Invoke-Page "buttons.find(b => b.id === '$ButtonId')"
    $x = $button.x + $button.w / 2
    $y = $button.y + $button.h / 2
    Send-CDP 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; button = 'left'; x = $x; y = $y; clickCount = 1 } | Out-Null
    Send-CDP 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; button = 'left'; x = $x; y = $y; clickCount = 1 } | Out-Null
}

function Start-Game {
    Press-GameButton 'play'
    Wait-Page 'snap.started && uiScreen === "play"'
}

function Send-Key([string]$Key, [string]$Code, [int]$Milliseconds = 150) {
    Send-CDP 'Input.dispatchKeyEvent' @{ type = 'keyDown'; key = $Key; code = $Code } | Out-Null
    Start-Sleep -Milliseconds $Milliseconds
    Send-CDP 'Input.dispatchKeyEvent' @{ type = 'keyUp'; key = $Key; code = $Code } | Out-Null
}

function Move-Player([double]$X, [double]$Z) {
    for ($attempt = 0; $attempt -lt 16; $attempt++) {
        $pos = Invoke-Page 'snap.player.pos'
        $dx = $X - $pos[0]
        $dz = $Z - $pos[1]
        if ([math]::Abs($dx) -lt 0.36 -and [math]::Abs($dz) -lt 0.36) { return }
        if ([math]::Abs($dx) -ge [math]::Abs($dz)) {
            $key = if ($dx -gt 0) { 'd' } else { 'a' }
            $distance = [math]::Abs($dx)
        } else {
            $key = if ($dz -gt 0) { 'w' } else { 's' }
            $distance = [math]::Abs($dz)
        }
        Send-Key $key "Key$($key.ToUpperInvariant())" ([int][math]::Max(55, $distance * 225))
        Start-Sleep -Milliseconds 115
    }
    throw "Could not move to $X,$Z. Last position: $pos"
}

function Read-AudioPeak([string]$Bus = 'music', [string]$Stimulus = '') {
    $probe = @'
(async () => {
  const analyser = audioCtx.createAnalyser();
  const samples = new Float32Array(analyser.fftSize);
  const bus = audioBus[__BUS__];
  bus.connect(analyser);
  try {
    __STIMULUS__
    let peak = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => setTimeout(resolve, 45));
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    }
    return peak;
  } finally { bus.disconnect(analyser); }
})()
'@
    Invoke-Page ($probe.Replace('__BUS__', "'$Bus'").Replace('__STIMULUS__', $Stimulus))
}

if ($HarnessOnly) { return }

try {
    $portFile = Join-Path $profile 'DevToolsActivePort'
    for ($attempt = 0; $attempt -lt 80 -and !(Test-Path -LiteralPath $portFile); $attempt++) {
        Start-Sleep -Milliseconds 75
    }
    $port = (Get-Content -LiteralPath $portFile)[0]
    $targets = Invoke-RestMethod "http://127.0.0.1:$port/json/list"
    $tab = $targets | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
    $socket.ConnectAsync([uri]$tab.webSocketDebuggerUrl,[Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null

    $scenes = @()
    if (!$SkipVisuals) {
        $scenes = @(@{ name = 'river'; port = $GatherPort; key = ' '; code = 'Space'; event = 'fish_caught' },
                    @{ name = 'restaurant'; port = $QuanPort; key = 'e'; code = 'KeyE'; event = 'dish_picked' })
    }
    foreach ($scene in $scenes) {
        Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width = 1280; height = 720; deviceScaleFactor = 1; mobile = $false } | Out-Null
        Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$($scene.port)/restart" -ContentType 'application/json' -Body '{}' | Out-Null
        Send-CDP 'Page.navigate' @{ url = "http://127.0.0.1:$($scene.port)/" } | Out-Null
        Start-Game
        Invoke-Page 'PixelArt.loaded.then(() => true)' | Out-Null
        $png = Send-CDP 'Page.captureScreenshot' @{ format = 'png'; captureBeyondViewport = $false }
        [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot "m4-$($scene.name)-1280x720.png"), [Convert]::FromBase64String($png.data))
        Invoke-Page @'
(() => {
  const canvas = document.getElementById("c");
  const chunks = [];
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" });
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  window.finishProofClip = () => new Promise(resolve => {
    recorder.onstop = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(new Blob(chunks, { type: "video/webm" }));
    };
    recorder.stop();
    recorder.stream.getTracks().forEach(track => track.stop());
  });
  recorder.start();
  return true;
})()
'@ | Out-Null
        Send-Key $scene.key $scene.code
        Wait-Page "snap.events.some(e => e.name === '$($scene.event)')"
        $result = Invoke-Page @'
new Promise(resolve => {
  const start = performance.now();
  let frames = 0;
  function measure(now) {
    frames++;
    if (now - start < 3500) requestAnimationFrame(measure);
    else resolve({ width: innerWidth, height: innerHeight, fps: Math.round(frames * 1000 / (now - start)), tick: snap.tick });
  }
  requestAnimationFrame(measure);
})
'@
        if ($result.width -ne 1280 -or $result.height -ne 720) { throw 'Incorrect viewport' }
        [pscustomobject]@{ Scene = $scene.name; Event = $scene.event; FPS = $result.fps; Tick = $result.tick }
        Wait-Page 'audioCtx?.state === "running"'
        $peak = Read-AudioPeak
        if ($peak -lt 0.001) { throw "Silent music bus: $($scene.name)" }
        "Music peak ($($scene.name)): $peak"
        if ($scene.name -eq 'restaurant') {
            Send-Key 'm' 'KeyM'
            Wait-Page '!soundOn && captionsOn'
            Start-Sleep -Milliseconds 350
            if ((Read-AudioPeak) -gt 0.001) { throw 'Music signal remained after mute' }
            Move-Player 9 2
            Send-Key 'e' 'KeyE'
            Wait-Page 'snap.hand?.dish_id === "ca_loc_nuong_trui" && snap.service_action?.kind === "wrong_table"'
            Move-Player 13 6
            Send-Key 'e' 'KeyE' 45
            Wait-Page 'snap.events.some(e => e.name === "served" && e.data.table_id === "T4")'
            Wait-Page 'captionLines.some(line => JSON.stringify(line).includes("ph\u1ee5c v\u1ee5"))'
            Move-Player 9 6
            Send-Key 'e' 'KeyE' 45
            Wait-Page 'snap.events.some(e => e.name === "table_cleaned" && e.data.table_id === "T3")'
            Start-Sleep -Milliseconds 500
        }
        $clip = Invoke-Page 'finishProofClip()'
        [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot "m4-$($scene.name)-1280x720.webm"), [Convert]::FromBase64String($clip))
        Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width = 1024; height = 576; deviceScaleFactor = 1; mobile = $false } | Out-Null
        Wait-Page 'innerWidth === 1024 && innerHeight === 576 && document.getElementById("c").clientHeight === 576'
        $small = Send-CDP 'Page.captureScreenshot' @{ format = 'png'; captureBeyondViewport = $false }
        [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot "m4-$($scene.name)-1024x576.png"), [Convert]::FromBase64String($small.data))
        if ($scene.name -eq 'restaurant') {
            Send-Key 'Escape' 'Escape'
            Wait-Page 'snap.paused'
            $tick = Invoke-Page 'snap.sim_tick'
            Start-Sleep -Milliseconds 200
            if ((Invoke-Page 'snap.sim_tick') -ne $tick) { throw 'Simulation advanced while paused' }
            Send-Key 'Escape' 'Escape'
            Wait-Page '!snap.paused'
            'Restaurant: rejected wrong table, served T4 with muted captions, cleaned T3, paused and resumed.'
            Send-CDP 'Network.enable' | Out-Null
            Send-CDP 'Network.emulateNetworkConditions' @{ offline = $true; latency = 0; downloadThroughput = 0; uploadThroughput = 0 } | Out-Null
            Wait-Page 'offline'
            Send-CDP 'Network.emulateNetworkConditions' @{ offline = $false; latency = 0; downloadThroughput = -1; uploadThroughput = -1 } | Out-Null
            Wait-Page '!offline'
            Invoke-Page 'fetch("/restart", {method:"POST"}).then(response => response.ok)' | Out-Null
            Wait-Page '!snap.started && snap.tick === 0'
            Send-CDP 'Network.setBlockedURLs' @{ urls = @('*vy-service-atlas.png') } | Out-Null
            Send-CDP 'Page.reload' @{ ignoreCache = $true } | Out-Null
            Start-Game
            Wait-Page 'PixelArt.loaded.then(results => results.some(result => result.status === "rejected")) && !soundOn && captionsOn'
            Send-Key 'e' 'KeyE'
            Wait-Page 'snap.events.some(e => e.name === "dish_picked")'
            'Restaurant: recovered after network loss, restarted and picked dish after reload with missing optional atlas.'
        }
    }
    if ($CampaignPort) {
        Send-CDP 'Network.setBlockedURLs' @{ urls = @() } | Out-Null
        Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$CampaignPort/restart" -ContentType 'application/json' -Body '{}' | Out-Null
        Send-CDP 'Page.navigate' @{ url = "http://127.0.0.1:$CampaignPort/" } | Out-Null
        Press-GameButton 'play'
        foreach ($day in 1..5) {
            Wait-Page "snap.day === $day && uiScreen === 'dayDialogue' && dialogueLine === 0"
            $dialogueTick = Invoke-Page 'snap.sim_tick'
            if ($day -eq 1) {
                $lineCount = Invoke-Page 'dayDialogue().length'
                for ($line = 0; $line -lt $lineCount; $line++) {
                    Wait-Page "dialogueLine === $line && uiScreen === 'dayDialogue'"
                    Send-Key 'Enter' 'Enter' 45
                    if (Invoke-Page "uiScreen === 'dayDialogue' && dialogueLine === $line") {
                        Press-GameButton 'dialogueNext'
                    }
                }
            } else {
                Send-Key 'Escape' 'Escape'
            }
            Wait-Page "snap.day === $day && uiScreen === 'dayIntro'"
            if ((Invoke-Page 'snap.sim_tick') -ne $dialogueTick) { throw 'The day clock ran during dialogue' }
            if ($day -eq 2) {
                Press-GameButton 'special:accept'
                Wait-Page 'snap.special_order?.status === "accepted"'
            } elseif ($day -eq 3) {
                Press-GameButton 'special:decline'
                Wait-Page 'snap.special_order?.status === "declined"'
            }
            Send-Key 'Enter' 'Enter'
            Wait-Page 'uiScreen === "eveningIntro" && snap.can_skip_empty_shift'
            if ($day -eq 2) { Wait-Page 'snap.special_order?.status === "missing"' }
            Press-GameButton 'emptyClose'
            Wait-Page 'uiScreen === "dayResult" && snap.day_result.money === 0'
            Send-Key 'Enter' 'Enter'
            Wait-Page 'uiScreen === "shop" && snap.started'
            Send-Key 'Enter' 'Enter'
        }
        Wait-Page 'uiScreen === "summary" && snap.days_completed === 5 && snap.reason === "days_complete"'
        Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width = 1280; height = 720; deviceScaleFactor = 1; mobile = $false } | Out-Null
        Wait-Page 'innerWidth === 1280 && innerHeight === 720'
        $summary = Send-CDP 'Page.captureScreenshot' @{ format = 'png'; captureBeyondViewport = $false }
        [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'm5-campaign-summary.png'), [Convert]::FromBase64String($summary.data))
        'Campaign: completed five days in Edge; accepted on day 2, declined on day 3, closed empty shifts and reconciled cash.'
    }
    if ($PracticePort) {
        Send-CDP 'Network.setBlockedURLs' @{ urls = @() } | Out-Null
        Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$PracticePort/restart" -ContentType 'application/json' -Body '{}' | Out-Null
        Send-CDP 'Page.navigate' @{ url = "http://127.0.0.1:$PracticePort/" } | Out-Null
        Start-Game
        Wait-Page 'snap.sim_tick > 0 && snap.nearby_idle_stove === "B1" && snap.cooking_menu.ca_loc_nuong_trui.can_cook'
        Send-Key 'e' 'KeyE'
        Wait-Page 'cookPicker?.stove === "B1"'
        Press-GameButton 'cook:ca_loc_nuong_trui'
        Wait-Page 'snap.stoves[0].state === "cooking"'
        Move-Player 5 8
        Wait-Page 'snap.nearby_idle_stove === "B2"'
        Send-Key 'e' 'KeyE'
        Press-GameButton 'cook:goi_bong_sung'
        Wait-Page 'snap.stoves.every(stove => stove.state === "cooking")'
        Send-Key 'Escape' 'Escape'
        Wait-Page 'snap.paused'
        $timers = Invoke-Page 'JSON.stringify(snap.stoves.map(stove => stove.cook_ticks_left))'
        Start-Sleep -Milliseconds 250
        if ((Invoke-Page 'JSON.stringify(snap.stoves.map(stove => stove.cook_ticks_left))') -ne $timers) { throw 'Cooking advanced while paused' }
        Send-Key 'Escape' 'Escape'
        Wait-Page '!snap.paused'
        Move-Player 2 8
        Wait-Page 'snap.stoves.every(stove => stove.state === "ready")'
        Send-Key 'e' 'KeyE'
        Move-Player 4 5
        Send-Key 'e' 'KeyE'
        Wait-Page 'snap.counter.slots[0]?.dish_id === "ca_loc_nuong_trui" && !snap.hand'
        Move-Player 5 8
        Send-Key 'e' 'KeyE'
        Move-Player 4 5
        Send-Key 'e' 'KeyE'
        Wait-Page 'snap.counter.slots[1]?.dish_id === "goi_bong_sung" && !snap.hand'
        Send-Key 'e' 'KeyE'
        Send-Key '2' 'Digit2'
        Wait-Page 'snap.hand?.dish_id === "goi_bong_sung" && !snap.counter.slots[1] && snap.counter.slots[0]'
        'Restaurant practice: cooked in parallel, paused both stoves, stored both dishes, picked the matching slot.'
        $bellPeak = Read-AudioPeak 'effects' @'
const events = ["B1", "B2"].map(stove_id => ({ tick: -19, name: "dish_ready", data: { stove_id } }));
processSfxFromEvents(events, {forcePlay: true});
processSfxFromEvents(events, {forcePlay: true});
for (const stove of ["B1", "B2"]) {
  if (captionLines.filter(line => line.text.endsWith(stove)).length !== 1) throw Error("Duplicate/missing caption: " + stove);
}
'@
        if ($bellPeak -lt 0.001 -or $bellPeak -gt 0.35) { throw "Simultaneous bell peak outside range: $bellPeak" }
        "Restaurant practice: both same-tick stove captions appeared once, bell peak $bellPeak."
    }
} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -InputObject $browser }
}
