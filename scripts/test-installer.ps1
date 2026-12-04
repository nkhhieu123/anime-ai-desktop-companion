$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot '../release') -Filter '*-x64-Setup.exe')
if ($installers.Count -ne 1) { throw 'Expected one x64 installer in release' }
$product = 'Anime AI Desktop Companion'
$uninstallKeys = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$existing = Get-ItemProperty -Path $uninstallKeys -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -eq $product }
if ($existing) { throw 'An existing installation requires a separate test profile' }
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$testRoot = Join-Path $tempRoot ('companion-installer-' + [guid]::NewGuid().ToString('N'))
$install = Join-Path $testRoot 'install'
$exe = Join-Path $install "$product.exe"
$uninstaller = Join-Path $install "Uninstall $product.exe"
$profileDir = Join-Path $testRoot 'profile'
$null = New-Item -Type Directory -Path $testRoot
$process = $null
try {
  # NSIS consumes everything following /D=, including spaces.
  $setup = Start-Process -FilePath $installers[0].FullName -ArgumentList "/S /D=$install" -PassThru -Wait -WindowStyle Hidden
  if ($setup.ExitCode -ne 0) { throw "Installer exited with $($setup.ExitCode)" }
  if (!(Test-Path -LiteralPath $uninstaller)) { throw 'Installer did not create its uninstaller' }
  $process = Start-Process -FilePath $exe -ArgumentList "--user-data-dir=`"$profileDir`"" -PassThru -WindowStyle Hidden
  $log = Join-Path $profileDir 'logs/companion.log'
  $ready = $false
  for ($i = 0; $i -lt 60 -and !$process.HasExited; $i++) {
    if ((Test-Path $log) -and (Select-String -Path $log -SimpleMatch 'companion started' -Quiet)) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (!$ready -or !(Test-Path (Join-Path $profileDir 'companion.sqlite'))) { throw 'Installed app failed to initialize' }
} finally {
  if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
  if (Test-Path -LiteralPath $uninstaller) {
    $remove = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru -Wait -WindowStyle Hidden
    if ($remove.ExitCode -ne 0) { throw 'Uninstaller failed' }
    for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath $exe); $i++) { Start-Sleep -Milliseconds 500 }
    if (Test-Path -LiteralPath $exe) { throw 'Application executable remains after uninstall' }
  }
  $actual = (Resolve-Path -LiteralPath $testRoot).Path
  if ([IO.Path]::GetDirectoryName($actual) -eq $tempRoot.TrimEnd('\') -and [IO.Path]::GetFileName($actual) -match '^companion-installer-[a-f0-9]{32}$') {
    Remove-Item -LiteralPath $actual -Recurse -Force
  }
}
Write-Host 'Verified Windows x64 install, startup and uninstall.'
