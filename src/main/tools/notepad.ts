import { execFile } from 'node:child_process';
import { join } from 'node:path';
import type { ToolCall } from './registry';

// Address only a visible editor inside one native Notepad window. Window messages
// stay bound to that control even when the confirmation dialog changes focus.
const program = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$call = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Editor {
  public delegate bool Each(IntPtr h,IntPtr arg);
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
  [DllImport("user32")] public static extern bool EnumChildWindows(IntPtr h,Each each,IntPtr arg);
  [DllImport("user32",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h,StringBuilder name,int size);
  [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
  [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32")] public static extern IntPtr WindowFromPoint(Point p);
  [DllImport("user32")] public static extern bool ScreenToClient(IntPtr h,ref Point p);
  [DllImport("user32",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h,uint msg,IntPtr w,IntPtr l,uint flags,uint timeout,out IntPtr result);
}
'@
$windows = @(Get-Process -Name notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
if ($windows.Count -ne 1) { throw 'Open one Notepad editor' }
$editors = [Collections.Generic.List[IntPtr]]::new()
$proc = $windows[0]
[void][Editor]::EnumChildWindows($proc.MainWindowHandle, {
  param($h,$arg)
  $name = [Text.StringBuilder]::new(128)
  [void][Editor]::GetClassName($h,$name,128)
  [uint32]$owner = 0
  [void][Editor]::GetWindowThreadProcessId($h,[ref]$owner)
  if ($owner -eq $proc.Id -and [Editor]::IsWindowVisible($h) -and $name.ToString() -in @('Edit','RichEditD2DPT')) { $editors.Add($h) }
  return $true
}, [IntPtr]::Zero)
if ($editors.Count -ne 1) { throw 'No unique editor' }
$editor = $editors[0]
function SendEditor($msg,$w,$l) {
  [IntPtr]$result = [IntPtr]::Zero
  if ([Editor]::SendMessageTimeout($editor,$msg,[IntPtr]$w,[IntPtr]$l,2,500,[ref]$result) -eq [IntPtr]::Zero) { throw 'Editor unavailable' }
}
switch ($call.name) {
  'type_text' { foreach ($ch in $call.args.text.ToCharArray()) { SendEditor 258 ([int]$ch) 0 } }
  'press_key' {
    $key = @{Left=37;Right=39;Up=38;Down=40;Home=36;End=35}[[string]$call.args.key]
    if (!$key) { throw 'Unknown key' }
    SendEditor 256 $key 0
    SendEditor 257 $key 0
  }
  'click_screen' {
    [void][Editor]::SetThreadDpiAwarenessContext([IntPtr](-4))
    $p = [Editor+Point]::new()
    $p.x=$call.args.x
    $p.y=$call.args.y
    if ([Editor]::WindowFromPoint($p) -ne $editor -or ![Editor]::ScreenToClient($editor,[ref]$p)) { throw 'Outside editor' }
    $point=($p.y -shl 16) -bor ($p.x -band 65535)
    SendEditor 513 1 $point
    SendEditor 514 0 $point
  }
  default { throw 'Unknown action' }
}
`;

export function editNotepad(call: ToolCall, signal: AbortSignal): Promise<void> {
  const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  return new Promise((resolve, reject) => {
    const child = execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', program], {
      windowsHide: true, timeout: 8000, signal,
    }, error => error ? reject(new Error('Notepad editor unavailable')) : resolve());
    child.stdin?.on('error', () => child.kill());
    child.stdin?.end(JSON.stringify(call), 'utf8');
  });
}
