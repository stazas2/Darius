import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createChildLogger } from '../../infrastructure/logging/index.js';
import type { VoiceState } from '../../modules/voice/voice-session.js';

const log = createChildLogger('overlay');

const STATE_COLORS: Record<VoiceState, [number, number, number]> = {
  off:          [50, 50, 50],
  idle:         [90, 90, 90],
  listening:    [99, 102, 241],    // indigo — same as EasyDic --accent
  transcribing: [99, 102, 241],    // indigo
  processing:   [204, 170, 68],    // yellow
  speaking:     [68, 136, 204],    // blue
};

const STATE_TOOLTIPS: Record<VoiceState, string> = {
  off: 'Выключен',
  idle: 'Жду команду',
  listening: 'Слушаю...',
  transcribing: 'Распознаю...',
  processing: 'Думаю...',
  speaking: 'Говорю...',
};

const BAR_STATES = new Set<VoiceState>(['listening', 'transcribing', 'speaking']);

const STATE_FILE = path.join(os.tmpdir(), 'darius-overlay-state.txt');

function buildOverlayScript(): string {
  const sf = STATE_FILE.replace(/\\/g, '\\\\');

  // Exact EasyDic parameters:
  // 5 bars, 4px wide, 3px gap, container 24px high
  // Heights: 40%, 70%, 100%, 70%, 40%
  // Animation: scaleY(0.5) → scaleY(1.2), 1s ease-in-out
  // Delays: 0.0, 0.1, 0.2, 0.1, 0.0

  return `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$stateFile = "${sf}"

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.Size = New-Object System.Drawing.Size(40, 32)
$form.BackColor = [System.Drawing.Color]::Magenta
$form.TransparencyKey = [System.Drawing.Color]::Magenta

# Enable double-buffering to prevent flickering
$form.GetType().GetMethod('SetStyle', [System.Reflection.BindingFlags]'Instance,NonPublic').Invoke($form, @(
  ([System.Windows.Forms.ControlStyles]::DoubleBuffer -bor
   [System.Windows.Forms.ControlStyles]::AllPaintingInWmPaint -bor
   [System.Windows.Forms.ControlStyles]::UserPaint), $true))

# Bottom center of screen
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Location = New-Object System.Drawing.Point(
  [int](($screen.Width - $form.Width) / 2 + $screen.Left),
  ($screen.Bottom - 44)
)

$barColor = [System.Drawing.Color]::FromArgb(99, 102, 241)
$showBars = $false
$startTime = [System.Diagnostics.Stopwatch]::StartNew()

# EasyDic exact values
$barW = 4
$barGap = 3
$containerH = 24
$barCount = 5
$baseHeights = @(0.40, 0.70, 1.00, 0.70, 0.40)
$delays = @(0.0, 0.1, 0.2, 0.1, 0.0)      # seconds

$form.Add_Paint({
  param($s, $e)
  $g = $e.Graphics
  $g.SmoothingMode = 'None'  # No anti-alias — prevents pink edges on transparency key

  if (-not $script:showBars) { return }

  $totalW = $script:barCount * $script:barW + ($script:barCount - 1) * $script:barGap
  $startX = [int](($form.Width - $totalW) / 2)
  $baseY = [int](($form.Height + $script:containerH) / 2)  # vertically centered

  $elapsed = $script:startTime.Elapsed.TotalSeconds

  for ($i = 0; $i -lt $script:barCount; $i++) {
    # Time with delay offset (1s cycle, same as CSS animation 1s)
    $t = ($elapsed - $script:delays[$i]) % 1.0
    if ($t -lt 0) { $t += 1.0 }

    # ease-in-out: CSS scaleY(0.5) at 0%/100%, scaleY(1.2) at 50%
    # Use cosine for smooth ease-in-out: cos maps 0→1→0 over one cycle
    $scale = 0.5 + 0.7 * (0.5 - 0.5 * [Math]::Cos(2 * [Math]::PI * $t))
    # scale oscillates between 0.5 and 1.2

    $h = [Math]::Max(2, [int]($script:containerH * $script:baseHeights[$i] * $scale))
    $x = $startX + $i * ($script:barW + $script:barGap)
    $y = $baseY - $h

    $brush = New-Object System.Drawing.SolidBrush($script:barColor)
    $g.FillRectangle($brush, $x, $y, $script:barW, $h)
    $brush.Dispose()
  }
})

# Draggable
$dragging = $false
$dragStart = New-Object System.Drawing.Point(0, 0)
$form.Add_MouseDown({ param($s, $e); $script:dragging = $true; $script:dragStart = $e.Location })
$form.Add_MouseMove({
  param($s, $e)
  if ($script:dragging) {
    $form.Location = New-Object System.Drawing.Point(
      ($form.Location.X + $e.X - $script:dragStart.X),
      ($form.Location.Y + $e.Y - $script:dragStart.Y)
    )
  }
})
$form.Add_MouseUp({ $script:dragging = $false })

$tip = New-Object System.Windows.Forms.ToolTip
$tip.SetToolTip($form, 'Darius')

$lastContent = ''

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 33  # ~30fps
$timer.Add_Tick({
  try {
    if ([System.IO.File]::Exists($stateFile)) {
      $content = [System.IO.File]::ReadAllText($stateFile).Trim()
      if ($content -ne $script:lastContent) {
        $script:lastContent = $content
        if ($content -eq 'QUIT') { $form.Close(); return }
        $parts = $content -split '\\|'
        if ($parts.Length -ge 5) {
          $r = [int]$parts[0]; $g2 = [int]$parts[1]; $b = [int]$parts[2]
          $label = $parts[3]
          $wasBars = $script:showBars
          $script:showBars = ($parts[4] -eq '1')
          $script:barColor = [System.Drawing.Color]::FromArgb($r, $g2, $b)
          $tip.SetToolTip($form, "Darius - $label")

          # Reset animation timer when bars appear
          if ($script:showBars -and -not $wasBars) {
            $script:startTime.Restart()
          }

          if (-not $script:showBars) { $form.Invalidate() }
        }
      }
    }

    if ($script:showBars) { $form.Invalidate() }
  } catch {}
})
$timer.Start()

[System.Windows.Forms.Application]::Run($form)
`;
}

let proc: ChildProcess | null = null;

export function startOverlay(): void {
  if (proc) return;

  const [r, g, b] = STATE_COLORS['off'];
  fs.writeFileSync(STATE_FILE, `${r}|${g}|${b}|${STATE_TOOLTIPS['off']}|0`);

  proc = spawn('powershell', ['-NoProfile', '-Command', buildOverlayScript()], {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  proc.stderr?.on('data', (data: Buffer) => {
    const msg = data.toString().trim();
    if (msg) log.warn({ stderr: msg }, 'Overlay error');
  });

  proc.on('exit', () => { proc = null; });
  log.info('Overlay started');
}

export function updateOverlay(state: VoiceState): void {
  const [r, g, b] = STATE_COLORS[state] ?? [90, 90, 90];
  const tip = STATE_TOOLTIPS[state] ?? state;
  const bars = BAR_STATES.has(state) ? '1' : '0';

  try {
    fs.writeFileSync(STATE_FILE, `${r}|${g}|${b}|${tip}|${bars}`);
  } catch { /* ignore */ }
}

export function stopOverlay(): void {
  try {
    fs.writeFileSync(STATE_FILE, 'QUIT');
  } catch { /* ignore */ }

  setTimeout(() => {
    proc?.kill();
    proc = null;
    try { fs.unlinkSync(STATE_FILE); } catch { /* ignore */ }
  }, 1000);

  log.info('Overlay stopped');
}
