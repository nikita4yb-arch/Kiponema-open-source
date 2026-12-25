$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = (Resolve-Path -LiteralPath (Join-Path $root 'node_modules\electron\dist\electron.exe')).Path
$icon = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'kiponema.ico')).Path
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$path = Join-Path $desktop 'Kiponema Community.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$arguments = '"' + $root + '"'
if ((Test-Path -LiteralPath $path) -and ($shortcut.TargetPath -ne $exe -or $shortcut.Arguments -ne $arguments)) {
    throw 'Kiponema Community.lnk belongs to a different application.'
}
$shortcut.TargetPath = $exe
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $root
$shortcut.Description = 'Открыть Kiponema в браузере'
$shortcut.IconLocation = "$icon,0"
$shortcut.Save()
$path
