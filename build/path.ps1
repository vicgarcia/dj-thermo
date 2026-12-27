# adds the dj-thermo command's folder to the PATH, or takes it out. run by the windows installer and
# uninstaller (installer.nsh). not done in nsis itself, whose strings stop at 1024 characters and
# would cut a long PATH short. reads the value unexpanded and writes it back as the same kind, so
# entries like %USERPROFILE%\bin survive (SetEnvironmentVariable would expand them for good)
param(
  [Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action,
  [Parameter(Mandatory)][ValidateSet('User', 'Machine')][string]$Scope,
  [Parameter(Mandatory)][string]$Folder
)
$ErrorActionPreference = 'Stop'

if ($Scope -eq 'Machine') {
  $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\CurrentControlSet\Control\Session Manager\Environment', $true)
} else {
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
}
$raw = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$kind = [Microsoft.Win32.RegistryValueKind]::ExpandString
if ($key.GetValueNames() -contains 'Path') { $kind = $key.GetValueKind('Path') }

$entries = @($raw -split ';' | Where-Object { $_ })
$others = @($entries | Where-Object { $_.TrimEnd('\') -ne $Folder.TrimEnd('\') })
$present = $others.Count -lt $entries.Count
if (($Action -eq 'add') -eq $present) { exit 0 }

if ($Action -eq 'add') { $others = $entries + $Folder }
$key.SetValue('Path', ($others -join ';'), $kind)
$key.Close()
