# Instala el sistema de contenidos de Grupo Nuwek en una computadora Windows que se queda encendida.
# Usa carpeta, puerto y tareas propias: puede convivir con otra instalacion del sistema.
# Lo abre "INSTALAR EN ESTA COMPUTADORA.bat" (como administrador).
param([int]$Agencias = 1)
$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Instalando Grupo Nuwek'
$SRC  = Split-Path -Parent $PSScriptRoot          # carpeta del sistema (donde está server.js)
$BASE = 'C:\GrupoNuwek'
function Paso($t) { Write-Host "`n>> $t" -ForegroundColor Magenta }
function Ok($t)   { Write-Host "   OK  $t" -ForegroundColor Green }
function Aviso($t){ Write-Host "   !!  $t" -ForegroundColor Yellow }

# ---------- 0. Permisos de administrador
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Abre el instalador con doble clic en "INSTALAR EN ESTA COMPUTADORA.bat" (pide permiso de administrador).' -ForegroundColor Red; Read-Host 'Enter para salir'; exit 1 }
if (-not (Test-Path (Join-Path $SRC 'server.js'))) { Write-Host "No encuentro server.js en $SRC" -ForegroundColor Red; Read-Host 'Enter para salir'; exit 1 }

Write-Host "`n  Grupo Nuwek - instalacion en esta computadora`n" -ForegroundColor Cyan

# ---------- 1. Node.js
Paso '1/7 Revisando Node.js'
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }
$node = Get-Command node -ErrorAction SilentlyContinue
$ver = if ($node) { [int]((node -v).TrimStart('v').Split('.')[0]) } else { 0 }
if ($ver -lt 20) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host '   Instalando Node.js LTS (2-5 minutos)...'
    winget install -e --id OpenJS.NodeJS.LTS --scope machine --accept-source-agreements --accept-package-agreements --silent | Out-Null
    Refresh-Path
  }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Aviso 'No pude instalar Node.js solo. Se abrira la pagina: descarga la version LTS, instalala con todo en "Siguiente" y vuelve a abrir este instalador.'
    Start-Process 'https://nodejs.org/es/download'; Read-Host 'Enter para salir'; exit 1
  }
}
Ok ("Node.js " + (node -v))

# ---------- 2. Nombres y contraseñas
Paso '2/7 Datos del panel'
$datos = Join-Path $SRC 'datos-nuwek.zip'
if (-not (Test-Path $datos)) { $datos = Join-Path (Split-Path -Parent $SRC) 'datos-nuwek.zip' }
$tieneDatos = Test-Path $datos
$conf = @()
for ($i = 1; $i -le $Agencias; $i++) {
  $port = 3009 + $i
  $nombre = Read-Host "   Nombre que veran los clientes (Enter = 'Grupo Nuwek')"
  if ([string]::IsNullOrWhiteSpace($nombre)) { $nombre = "Grupo Nuwek" }
  $pass = $null
  if (-not ($i -eq 1 -and $tieneDatos)) {
    do {
      $s = Read-Host "   Contrasena para entrar al panel de '$nombre' (minimo 8 caracteres)" -AsSecureString
      $pass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
      if ($pass.Length -lt 8) { Aviso 'Debe tener al menos 8 caracteres.' }
    } while ($pass.Length -lt 8)
  }
  $conf += [pscustomobject]@{ N = $i; Nombre = $nombre; Port = $port; Pass = $pass; Dir = (Join-Path $BASE "panel") }
}
if ($tieneDatos) { Ok "Se encontro datos-nuwek.zip: tus clientes actuales van a '$($conf[0].Nombre)' con tu misma contrasena." }
else { Aviso 'No hay datos-nuwek.zip: el panel empieza con la marca Grupo Nuwek ya cargada.' }

# ---------- 3. Copiar el sistema
Paso '3/7 Copiando el sistema'
foreach ($a in $conf) {
  $task = "Grupo Nuwek - panel"
  if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue }
  New-Item -ItemType Directory -Force -Path $a.Dir | Out-Null
  robocopy $SRC $a.Dir /E /XD node_modules data bin .git /XF .env datos-nuwek.zip server.pid /NFL /NDL /NJH /NJS /NP | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $a.Dir 'data') | Out-Null
  Ok "$($a.Nombre) -> $($a.Dir)"
}

# Datos anteriores -> panel (solo si su carpeta data está vacía, para no pisar nada)
$envFile = { param($dir) Join-Path $dir '.env' }
if ($tieneDatos) {
  $d1 = $conf[0].Dir
  if (Test-Path (Join-Path $d1 'data\db.json')) { Aviso "El panel ya tenia datos: no se reemplazan (borra $d1\data si quieres volver a copiarlos)." }
  else {
    $tmp = Join-Path $env:TEMP ('nuwek-datos-' + [guid]::NewGuid())
    Expand-Archive -Path $datos -DestinationPath $tmp -Force
    $dd = Get-ChildItem $tmp -Recurse -Directory -Filter data | Select-Object -First 1
    $ee = Get-ChildItem $tmp -Recurse -Force -File -Filter .env | Select-Object -First 1
    if ($dd) { robocopy $dd.FullName (Join-Path $d1 'data') /E /XF server.pid detener.flag /NFL /NDL /NJH /NJS /NP | Out-Null; Ok 'Clientes, archivos y conexiones copiados' } else { Aviso 'datos-nuwek.zip no trae la carpeta data' }
    if ($ee) { Copy-Item $ee.FullName (& $envFile $d1) -Force; Ok 'Archivo .env copiado' }
    Remove-Item $tmp -Recurse -Force
  }
}

# .env del panel: puerto, nombre y contraseña propios
function Set-EnvVar($file, $key, $val) {
  $lines = if (Test-Path $file) { @(Get-Content $file -Encoding UTF8) } else { @() }
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^\s*$key=") { $found = $true; "$key=$val" } else { $_ } })
  if (-not $found) { $lines += "$key=$val" }
  [IO.File]::WriteAllLines($file, [string[]]$lines, (New-Object Text.UTF8Encoding $false))
}
foreach ($a in $conf) {
  $f = & $envFile $a.Dir
  if (-not (Test-Path $f)) { Copy-Item (Join-Path $a.Dir '.env.example') $f }
  Set-EnvVar $f 'PORT' $a.Port
  Set-EnvVar $f 'APP_NAME' $a.Nombre
  Set-EnvVar $f 'TUNNEL' 'quick'
  Set-EnvVar $f 'DEMO_MODE' 'false'
  if ($a.Pass) { Set-EnvVar $f 'APP_PASSWORD' $a.Pass }
  # El nombre guardado desde Ajustes tiene prioridad: se actualiza también ahí
  $sj = Join-Path $a.Dir 'data\settings.json'
  if (Test-Path $sj) { try { $j = Get-Content $sj -Raw -Encoding UTF8 | ConvertFrom-Json; $j | Add-Member -Force NoteProperty APP_NAME $a.Nombre; [IO.File]::WriteAllText($sj, ($j | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false)) } catch { } }
}
Ok 'Puerto, nombre y contrasena listos'

# ---------- 4. Dependencias
Paso '4/7 Instalando dependencias (1-3 minutos)'
foreach ($a in $conf) {
  Push-Location $a.Dir
  cmd /c "npm ci --omit=dev --no-audit --no-fund --loglevel=error" | Out-Host
  if ($LASTEXITCODE -ne 0) { cmd /c "npm install --omit=dev --no-audit --no-fund --loglevel=error" | Out-Host }
  Pop-Location
  Ok $a.Nombre
}

# ---------- 5. Que nunca se duerma
Paso '5/7 Configurando la computadora para que no se apague ni se duerma'
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
powercfg /change monitor-timeout-ac 10 | Out-Null
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0 2>$null | Out-Null
powercfg /setactive SCHEME_CURRENT | Out-Null
Ok 'Sin suspension con el cargador conectado; puedes cerrar la tapa'
New-NetFirewallRule -DisplayName 'Grupo Nuwek (red local)' -Direction Inbound -Protocol TCP -LocalPort ([string[]]($conf | ForEach-Object { [string]$_.Port })) -Profile Private -Action Allow -ErrorAction SilentlyContinue | Out-Null

# ---------- 6. Arranque automático (aunque nadie inicie sesión)
Paso '6/7 Encendido automatico al prender la computadora'
foreach ($a in $conf) {
  $task = "Grupo Nuwek - panel"
  # Arranque con la ruta completa de Node (la tarea corre como SYSTEM, sin el PATH del usuario)
  $nodeExe = (Get-Command node).Source
  $bat = Join-Path $a.Dir 'servicio.bat'
  $svc = @('@echo off', 'rem Lo arranca la tarea programada de Windows. Reinicia el panel si se cae.', "cd /d `"$($a.Dir)`"", 'if not exist data mkdir data', 'if exist data\detener.flag del data\detener.flag',
    ':loop', "`"$nodeExe`" server.js >> data\servidor.log 2>&1", 'if exist data\detener.flag (del data\detener.flag & exit /b)', 'timeout /t 5 >nul', 'goto loop')
  [IO.File]::WriteAllLines($bat, [string[]]$svc, (New-Object Text.ASCIIEncoding))
  $act = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$bat`"" -WorkingDirectory $a.Dir
  $trg = New-ScheduledTaskTrigger -AtStartup
  $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
  $pr  = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  Register-ScheduledTask -TaskName $task -Action $act -Trigger $trg -Settings $set -Principal $pr -Force | Out-Null
  Remove-Item (Join-Path $a.Dir 'data\servidor.log') -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName $task
  Ok "$($a.Nombre): se enciende solo (tarea '$task')"
}

# ---------- 7. Esperar y mostrar las direcciones
Paso '7/7 Encendiendo los paneles y abriendo su direccion en internet (hasta 2 minutos)'
$res = @()
foreach ($a in $conf) {
  $url = $null; $local = "http://localhost:$($a.Port)"; $up = $false
  for ($t = 0; $t -lt 60; $t++) {
    Start-Sleep 2
    if (-not $up) { try { Invoke-WebRequest -UseBasicParsing "$local/api/me" -TimeoutSec 2 | Out-Null; $up = $true } catch { } }
    $log = Join-Path $a.Dir 'data\servidor.log'
    if (Test-Path $log) { $m = Select-String -Path $log -Pattern 'Panel en internet[^:]*: (https://\S+)' | Select-Object -Last 1; if ($m) { $url = $m.Matches[0].Groups[1].Value } }
    if ($up -and $url) { break }
  }
  $res += [pscustomobject]@{ Agencia = $a.Nombre; Local = $local; Internet = $(if ($url) { $url } else { '(aun no aparece: ver "VER DIRECCIONES.bat")' }); Up = $up }
}

# Botones de ayuda en C:\GrupoNuwek
$tasks = ($conf | ForEach-Object { "Grupo Nuwek - panel" })
$ver = @('@echo off', 'title Direcciones de Grupo Nuwek', 'echo.')
foreach ($a in $conf) { $ver += "echo $($a.Nombre)"; $ver += "echo    En esta computadora: http://localhost:$($a.Port)"; $ver += "powershell -NoProfile -Command `"`$m = Select-String -Path '$($a.Dir)\data\servidor.log' -Pattern 'Panel en internet[^:]*: (https://\S+)' -ErrorAction SilentlyContinue | Select-Object -Last 1; if (`$m) { '   Desde internet:     ' + `$m.Matches[0].Groups[1].Value } else { '   Desde internet:     (todavia no hay; espera 1 minuto)' }`""; $ver += 'echo.' }
$ver += 'pause'
[IO.File]::WriteAllLines((Join-Path $BASE 'VER DIRECCIONES.bat'), [string[]]$ver, (New-Object Text.ASCIIEncoding))
$rei = @('@echo off', 'net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath ''%~f0''" & exit /b)', 'echo Reiniciando los paneles...')
foreach ($t in $tasks) { $rei += "schtasks /End /TN `"$t`" >nul 2>&1" }
foreach ($a in $conf) { $rei += "if exist `"$($a.Dir)\data\server.pid`" for /f %%p in ($($a.Dir)\data\server.pid) do taskkill /pid %%p /t /f >nul 2>&1" }
$rei += 'timeout /t 3 >nul'
foreach ($t in $tasks) { $rei += "schtasks /Run /TN `"$t`" >nul" }
$rei += 'echo Listo. En 1 minuto abre VER DIRECCIONES.bat'; $rei += 'pause'
[IO.File]::WriteAllLines((Join-Path $BASE 'REINICIAR PANELES.bat'), [string[]]$rei, (New-Object Text.ASCIIEncoding))
$det = @('@echo off', 'net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath ''%~f0''" & exit /b)')
foreach ($a in $conf) { $det += "echo.> `"$($a.Dir)\data\detener.flag`""; $det += "if exist `"$($a.Dir)\data\server.pid`" for /f %%p in ($($a.Dir)\data\server.pid) do taskkill /pid %%p /t /f >nul 2>&1" }
foreach ($t in $tasks) { $det += "schtasks /End /TN `"$t`" >nul 2>&1" }
$det += 'echo Paneles detenidos. Vuelven solos al reiniciar la computadora, o con REINICIAR PANELES.bat'; $det += 'pause'
[IO.File]::WriteAllLines((Join-Path $BASE 'DETENER PANELES.bat'), [string[]]$det, (New-Object Text.ASCIIEncoding))

# Accesos directos en el escritorio
$desk = [Environment]::GetFolderPath('CommonDesktopDirectory')
foreach ($a in $conf) { Set-Content -Path (Join-Path $desk "Panel $($a.Nombre).url") -Value "[InternetShortcut]`r`nURL=http://localhost:$($a.Port)/" -Encoding ASCII }
$txt = @("Grupo Nuwek - direcciones ($(Get-Date -Format 'dd/MM/yyyy HH:mm'))", '')
foreach ($r in $res) { $txt += "$($r.Agencia)"; $txt += "   En esta computadora: $($r.Local)"; $txt += "   Desde cualquier lugar: $($r.Internet)"; $txt += '' }
$txt += 'La direccion de internet cambia si la computadora se reinicia, hasta que conectes tu dominio (Ajustes > Internet y acceso > Mi dominio).'
$txt += 'Para verlas otra vez: abre "VER DIRECCIONES.bat" en C:\GrupoNuwek'
[IO.File]::WriteAllLines((Join-Path $desk 'DIRECCIONES Grupo Nuwek.txt'), [string[]]$txt, (New-Object Text.UTF8Encoding $true))

Write-Host "`n==========================================================" -ForegroundColor Green
foreach ($r in $res) {
  Write-Host ("  " + $r.Agencia) -ForegroundColor Cyan
  Write-Host ("     Esta computadora:  " + $r.Local)
  Write-Host ("     Desde internet:    " + $r.Internet)
  if (-not $r.Up) { Aviso '     No respondio todavia. Espera 1 minuto y abre VER DIRECCIONES.bat' }
}
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  Las direcciones quedaron en tu escritorio: 'DIRECCIONES Grupo Nuwek.txt'"
Write-Host "  IMPORTANTE: apaga el sistema de tu laptop anterior para que no publique doble.`n"
Read-Host 'Enter para cerrar'
