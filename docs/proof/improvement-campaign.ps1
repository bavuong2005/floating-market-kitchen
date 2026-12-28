param([int]$GamePort = 8913)

. "$PSScriptRoot/check-live-visuals.ps1" -HarnessOnly
$log = [Collections.Generic.List[object]]::new()

function State { Invoke-Page 'snap' }

function Walk-Toward([double[]]$Position, [string]$Phase, [int]$Duration = 200) {
    $state = State
    $dx = $Position[0] - $state.player.pos[0]
    $dy = $Position[1] - $state.player.pos[1]
    $horizontal = [math]::Abs($dx) -gt 0.22
    $vertical = [math]::Abs($dy) -gt 0.22
    $keys = @()
    if ($horizontal) { $keys += $(if ($dx -gt 0) { 'd' } else { 'a' }) }
    if ($vertical) {
        $down = if ($Phase -eq 'quan') { $dy -lt 0 } else { $dy -gt 0 }
        $keys += $(if ($down) { 's' } else { 'w' })
    }
    foreach ($key in $keys) { Send-CDP 'Input.dispatchKeyEvent' @{ type='keyDown'; key=$key; code="Key$($key.ToUpperInvariant())" } | Out-Null }
    Start-Sleep -Milliseconds $Duration
    foreach ($key in $keys) { Send-CDP 'Input.dispatchKeyEvent' @{ type='keyUp'; key=$key; code="Key$($key.ToUpperInvariant())" } | Out-Null }
}

function Distance($A, $B) { [math]::Sqrt([math]::Pow($A[0]-$B[0],2)+[math]::Pow($A[1]-$B[1],2)) }

function Capture([string]$Name) {
    $png = Send-CDP 'Page.captureScreenshot' @{ format='png'; captureBeyondViewport=$false }
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot $Name), [Convert]::FromBase64String($png.data))
}

try {
    $portFile = Join-Path $profile 'DevToolsActivePort'
    for ($attempt=0; $attempt -lt 80 -and !(Test-Path -LiteralPath $portFile); $attempt++) { Start-Sleep -Milliseconds 75 }
    $port = (Get-Content -LiteralPath $portFile)[0]
    $targets = Invoke-RestMethod "http://127.0.0.1:$port/json/list"
    $tab = $targets | Where-Object type -eq 'page' | Select-Object -First 1
    $socket.ConnectAsync([uri]$tab.webSocketDebuggerUrl,[Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    Send-CDP 'Emulation.setFocusEmulationEnabled' @{ enabled=$true } | Out-Null
    Send-CDP 'Emulation.setDeviceMetricsOverride' @{ width=1280; height=720; deviceScaleFactor=1; mobile=$false } | Out-Null
    Send-CDP 'Page.navigate' @{ url="http://127.0.0.1:$GamePort/" } | Out-Null
    Wait-Page 'typeof snap !== "undefined" && snap && typeof buttons !== "undefined"'
    if (Invoke-Page '!!snap.saved_campaign') { Press-GameButton 'resumeCampaign' }
    else { Press-GameButton 'play' }
    Wait-Page 'uiScreen !== "menu"'
    $deadline = [datetime]::UtcNow.AddMinutes(40)
    $currentDay = 0
    $lastCapture = 0
    while ([datetime]::UtcNow -lt $deadline) {
        $state = State
        if ($state.error) { throw $state.error }
        $screen = Invoke-Page 'uiScreen'
        if ($state.day -ne $currentDay) {
            $currentDay = $state.day
            "Day $currentDay entered at sim_tick=$($state.sim_tick)"
            $log.Add(@{ day=$currentDay; tick=$state.sim_tick; phase=$state.phase; money=$state.money })
        }
        if ($screen -eq 'dayDialogue') { Send-Key 'Escape' 'Escape' 40; continue }
        if ($screen -eq 'endingDialogue') { Capture 'improvement/phase-5/vision-ending.png'; Send-Key 'Escape' 'Escape' 40; continue }
        if ($screen -eq 'summary') { Capture 'improvement/phase-5/vision-summary.png'; break }
        if ($screen -eq 'dayIntro') {
            if ($state.special_order.status -eq 'offered') {
                Press-GameButton $(if ($state.day -eq 2) { 'special:accept' } else { 'special:decline' })
            }
            Send-Key 'Enter' 'Enter' 45
            continue
        }
        if ($screen -eq 'eveningIntro') {
            if ($state.can_skip_empty_shift) {
                Press-GameButton $(if ($state.has_fallback_meal) { 'emptyPorridge' } else { 'emptyClose' })
            } else {
                $choices = $state.menu_options.psobject.Properties | Where-Object { $_.Value.portions -gt 0 } | Sort-Object { $_.Value.cook_s }
                $selected = @($choices | Select-Object -First 3 | ForEach-Object Name)
                if ($state.special_order.status -eq 'waiting' -and $state.special_order.dish -notin $selected) {
                    $selected = @($state.special_order.dish) + @($selected | Select-Object -First 2)
                }
                foreach ($dish in $selected) { Press-GameButton "menu:$dish" }
                Capture "improvement/phase-5/vision-menu-day-$currentDay.png"
                Press-GameButton 'confirmMenu'
            }
            Wait-Page 'uiScreen === "play" || uiScreen === "dayResult"'
            if ($currentDay -eq 1) {
                Invoke-Page @'
(() => {
  const recorder = new MediaRecorder(document.getElementById("c").captureStream(30), { mimeType: "video/webm" });
  const chunks = [];
  window.visionClip = new Promise(resolve => {
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(new Blob(chunks, { type: "video/webm" }));
    };
  });
  recorder.start();
  setTimeout(() => { recorder.stop(); recorder.stream.getTracks().forEach(track => track.stop()); }, 20000);
  return true;
})()
'@ | Out-Null
            }
            continue
        }
        if ($screen -eq 'dayResult') {
            Capture "vision-result-day-$currentDay.png"
            if ($currentDay -eq 1 -and (Invoke-Page '!!window.visionClip')) {
                $clip = Invoke-Page 'visionClip'
                [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'improvement/phase-5/vision-restaurant-play.webm'), [Convert]::FromBase64String($clip))
            }
            $log.Add($state.day_result)
            Send-Key 'Enter' 'Enter' 45
            continue
        }
        if ($screen -eq 'shop') {
            foreach ($upgrade in @('cooler','basket','stove','seat','oxygen')) {
                $entry = $state.shop.$upgrade
                if ($entry.next -and $entry.next.price -le $state.money) {
                    Press-GameButton "buy_$upgrade"
                    Start-Sleep -Milliseconds 120
                    $state = State
                }
            }
            Send-Key 'Enter' 'Enter' 45
            Start-Sleep -Milliseconds 150
            continue
        }
        if ($state.paused) { Send-Key 'Escape' 'Escape' 45; continue }
        if ($state.phase -eq 'gather') {
            $pos = $state.player.pos
            $danger = @($state.monsters | Where-Object { (Distance $pos $_.pos) -lt 8 })
            if ($danger.Count -and $pos[1] -ge 9) {
                Walk-Toward @($pos[0],0) 'gather'
                continue
            }
            $counts = @{}
            foreach ($item in $state.hold) { $counts[$item.kind]++ }
            $need = $state.day_plan.ingredients
            $missing = @($need.psobject.Properties | Where-Object { $counts[$_.Name] -lt $_.Value })
            $returnTime = (Distance $pos @(2,0))/4 + 7
            if (!$missing.Count -or $state.hold_count -ge $state.hold_capacity -or $state.time_left_ticks/60 -lt $returnTime) {
                if ((Distance $pos @(2,0)) -le 2.5) { Send-Key 'e' 'KeyE' 45 }
                else { Walk-Toward @(2,0) 'gather' }
                continue
            }
            if (!$state.player.at_surface -and $state.player.oxygen_ticks/60 -lt $pos[1]/4 + 4) {
                Walk-Toward @($pos[0],0) 'gather'
                continue
            }
            if ($state.player.at_surface -and $state.player.oxygen_ticks -lt $state.player.oxygen_max_ticks*0.8) {
                Start-Sleep -Milliseconds 180
                continue
            }
            $targets = @()
            foreach ($fish in $state.fish) {
                if ($fish.kind -in $missing.Name) { $targets += @{ pos=$fish.pos; kind=$fish.kind; type='fish'; distance=(Distance $pos $fish.pos) } }
            }
            foreach ($node in $state.nodes) {
                if ($node.kind -in $missing.Name -and $node.ready) { $targets += @{ pos=$node.pos; kind=$node.kind; type='node'; distance=(Distance $pos $node.pos) } }
            }
            $target = $targets | Sort-Object distance | Select-Object -First 1
            if (!$target) { Start-Sleep -Milliseconds 200; continue }
            if ($target.type -eq 'fish' -and $target.distance -lt 1.8 -and !$state.player.at_surface) {
                Send-Key ' ' 'Space' 45
            } elseif ($target.type -eq 'node' -and $target.distance -lt 1.7 -and $state.player.at_surface) {
                Send-Key 'e' 'KeyE' 45
            } else { Walk-Toward $target.pos 'gather' }
            if ($lastCapture -ne $currentDay -and $state.hold_count -gt 0) {
                Capture "vision-river-day-$currentDay.png"
                $lastCapture = $currentDay
            }
        } elseif ($state.phase -eq 'quan') {
            $action = $state.service_action
            if ($state.hand) {
                $order = $state.customers | Where-Object id -eq $state.hand.order_id | Select-Object -First 1
                if ($order) {
                    $table = $state.tables | Where-Object id -eq $order.table_id | Select-Object -First 1
                    if ((Distance $state.player.pos $table.pos) -lt 1.2) {
                        Send-Key 'e' 'KeyE' 45
                        Wait-Page '!snap.hand'
                    }
                    else { Walk-Toward $table.pos 'quan' }
                } else {
                    if ((Distance $state.player.pos $state.counter.pos) -lt 0.9) {
                        Send-Key 'e' 'KeyE' 45
                        Wait-Page '!snap.hand'
                    }
                    else { Walk-Toward $state.counter.pos 'quan' }
                }
                continue
            }
            $ready = $state.stoves | Where-Object state -eq 'ready' | Select-Object -First 1
            $dirty = $state.tables | Where-Object dirty | Select-Object -First 1
            $idle = $state.stoves | Where-Object state -eq 'idle' | Select-Object -First 1
            $waiting = $state.customers | Where-Object order_status -eq 'reserved' | Select-Object -First 1
            if ($ready) {
                if ((Distance $state.player.pos $ready.pos) -lt 1.2) {
                    Send-Key 'e' 'KeyE' 45
                    Wait-Page '!!snap.hand'
                }
                else { Walk-Toward $ready.pos 'quan' }
            } elseif ($action.kind -eq 'turn_fish') {
                Send-Key 'e' 'KeyE' 45
            } elseif ($idle -and $waiting) {
                if ((Distance $state.player.pos $idle.pos) -lt 1.1) {
                    Wait-Page "snap.nearby_idle_stove === '$($idle.id)'"
                    Send-Key 'e' 'KeyE' 45
                    Wait-Page "cookPicker?.stove === '$($idle.id)'"
                    Press-GameButton "cook:$($waiting.dish_id)"
                    Wait-Page "snap.stoves.find(stove => stove.id === '$($idle.id)').state === 'cooking'"
                } else { Walk-Toward $idle.pos 'quan' }
            } elseif ($dirty) {
                if ((Distance $state.player.pos $dirty.pos) -lt 1.2) {
                    Send-Key 'e' 'KeyE' 45
                    Wait-Page "!snap.tables.find(table => table.id === '$($dirty.id)').dirty"
                }
                else { Walk-Toward $dirty.pos 'quan' }
            } elseif ($state.can_close_early) {
                if (Invoke-Page 'uiScreen==="play" && buttons.some(b=>b.id==="closeShop")') { Press-GameButton 'closeShop' }
            }
            else { Start-Sleep -Milliseconds 180 }
        }
    }
    $final = State
    if (!$final.finished -or $final.days_completed -ne 5) { throw 'Campaign did not reach day 5.' }
    $report = Invoke-RestMethod "http://127.0.0.1:$GamePort/report"
    $report | ConvertTo-Json -Depth 16 | Set-Content -Encoding UTF8 (Join-Path $PSScriptRoot 'improvement/phase-5/vision-real-campaign-report.json')
    $log | ConvertTo-Json -Depth 12 | Set-Content -Encoding UTF8 (Join-Path $PSScriptRoot 'improvement/phase-5/vision-real-campaign-log.json')
    "PASS: five days with real keyboard/mouse input, default durations, seed $($final.seed), score $($final.score)."
} catch {
    try {
        Capture 'improvement/phase-5/vision-qa-failure.png'
        Invoke-Page '({screen:uiScreen,paused:snap?.paused,focus:document.hasFocus(),picker:cookPicker,keys:[...down],pending:pauseRequest})' | ConvertTo-Json -Depth 6 | Write-Output
    } catch {}
    throw
} finally {
    $socket.Dispose()
    if (!$browser.HasExited) { Stop-Process -InputObject $browser }
}
