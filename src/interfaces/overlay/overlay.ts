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
  listening:    [68, 204, 102],
  transcribing: [102, 102, 204],
  processing:   [204, 170, 68],
  speaking:     [68, 136, 204],
};

const STATE_TOOLTIPS: Record<VoiceState, string> = {
  off: 'Выключен',
  idle: 'Жду Дариус',
  listening: 'Слушаю...',
  transcribing: 'Распознаю...',
  processing: 'Думаю...',
  speaking: 'Говорю...',
};

const STATE_FILE = path.join(os.tmpdir(), 'darius-overlay-state.txt');

function buildOverlayScript(): string {
  const sf = STATE_FILE.replace(/\\/g, '\\\\');

  return `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$stateFile = "${sf}"

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.Size = New-Object System.Drawing.Size(26, 26)
$form.BackColor = [System.Drawing.Color]::Magenta
$form.TransparencyKey = [System.Drawing.Color]::Magenta

$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Location = New-Object System.Drawing.Point(($screen.Right - 42), ($screen.Bottom - 42))

$circleColor = [System.Drawing.Color]::FromArgb(50, 50, 50)

$form.Add_Paint({
  param($s, $e)
  $g = $e.Graphics
  $g.SmoothingMode = 'AntiAlias'
  $brush = New-Object System.Drawing.SolidBrush($circleColor)
  $g.FillEllipse($brush, 3, 3, 20, 20)
  $brush.Dispose()
})

$dragging = $false
$dragStart = New-Object System.Drawing.Point(0, 0)
$form.Add_MouseDown({
  param($s, $e)
  $script:dragging = $true
  $script:dragStart = $e.Location
})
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
$timer.Interval = 200
$timer.Add_Tick({
  try {
    if ([System.IO.File]::Exists($stateFile)) {
      $content = [System.IO.File]::ReadAllText($stateFile).Trim()
      if ($content -ne $lastContent) {
        $lastContent = $content
        if ($content -eq 'QUIT') {
          $form.Close()
          return
        }
        $parts = $content -split '\\|'
        if ($parts.Length -ge 4) {
          $r = [int]$parts[0]
          $g2 = [int]$parts[1]
          $b = [int]$parts[2]
          $label = $parts[3]
          $script:circleColor = [System.Drawing.Color]::FromArgb($r, $g2, $b)
          $tip.SetToolTip($form, "Darius - $label")
          $form.Invalidate()
        }
      }
    }
  } catch {}
})
$timer.Start()

[System.Windows.Forms.Application]::Run($form)
`;
}

let proc: ChildProcess | null = null;

export function startOverlay(): void {
  if (proc) return;

  // Write initial state
  const [r, g, b] = STATE_COLORS['off'];
  fs.writeFileSync(STATE_FILE, `${r}|${g}|${b}|${STATE_TOOLTIPS['off']}`);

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

  try {
    fs.writeFileSync(STATE_FILE, `${r}|${g}|${b}|${tip}`);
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
