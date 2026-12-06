@echo off
chcp 65001 >nul
setlocal
set "APP_ROOT=%~dp0"
if "%APP_ROOT:~-1%"=="\" set "APP_ROOT=%APP_ROOT:~0,-1%"

echo ============================================================
echo   Kara Altinin Pesinde - Hacivat ve Karagoz
echo   Yerel sunucu baslatiliyor (kurulum gerektirmez)...
echo ============================================================

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = [System.IO.Path]::GetFullPath($env:APP_ROOT);" ^
  "$port = 0;" ^
  "foreach ($p in 4173..4199) {" ^
  "  try {" ^
  "    $l = New-Object System.Net.HttpListener;" ^
  "    $l.Prefixes.Add('http://127.0.0.1:' + $p + '/');" ^
  "    $l.Start();" ^
  "    $port = $p;" ^
  "    $listener = $l;" ^
  "    break;" ^
  "  } catch { if ($l) { $l.Close() } }" ^
  "}" ^
  "if ($port -eq 0) { Write-Host 'HATA: Uygun port bulunamadi.' -ForegroundColor Red; exit 1 }" ^
  "$url = 'http://127.0.0.1:' + $port + '/';" ^
  "Write-Host ('Sunucu hazir: ' + $url) -ForegroundColor Green;" ^
  "Write-Host 'Gosteriyi izledikten sonra bu pencereyi kapatabilirsiniz.';" ^
  "Start-Process $url;" ^
  "$mime = @{'.html'='text/html; charset=utf-8';'.js'='application/javascript; charset=utf-8';'.mjs'='application/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.json'='application/json; charset=utf-8';'.png'='image/png';'.jpg'='image/jpeg';'.jpeg'='image/jpeg';'.svg'='image/svg+xml';'.mp3'='audio/mpeg';'.wav'='audio/wav';'.ico'='image/x-icon'};" ^
  "try {" ^
  "  while ($listener.IsListening) {" ^
  "    $ctx = $listener.GetContext();" ^
  "    $reqPath = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath);" ^
  "    if ($reqPath -eq '/') { $reqPath = '/index.html' }" ^
  "    $rel = $reqPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar);" ^
  "    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $rel));" ^
  "    $res = $ctx.Response;" ^
  "    if (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {" ^
  "      $res.StatusCode = 404; $res.Close(); continue;" ^
  "    }" ^
  "    $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant();" ^
  "    $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' };" ^
  "    $bytes = [System.IO.File]::ReadAllBytes($fullPath);" ^
  "    $range = $ctx.Request.Headers['Range'];" ^
  "    if ($range -and $range -match '^bytes=(\d+)-(\d*)$') {" ^
  "      $start = [int64]$matches[1];" ^
  "      $end = if ($matches[2]) { [int64]$matches[2] } else { $bytes.Length - 1 };" ^
  "      if ($end -ge $bytes.Length) { $end = $bytes.Length - 1 }" ^
  "      $len = $end - $start + 1;" ^
  "      $res.StatusCode = 206;" ^
  "      $res.AddHeader('Accept-Ranges', 'bytes');" ^
  "      $res.AddHeader('Content-Range', ('bytes ' + $start + '-' + $end + '/' + $bytes.Length));" ^
  "      $res.ContentLength64 = $len;" ^
  "      $res.OutputStream.Write($bytes, [int]$start, [int]$len);" ^
  "    } else {" ^
  "      $res.StatusCode = 200;" ^
  "      $res.AddHeader('Accept-Ranges', 'bytes');" ^
  "      $res.ContentLength64 = $bytes.Length;" ^
  "      $res.OutputStream.Write($bytes, 0, $bytes.Length);" ^
  "    }" ^
  "    $res.Close();" ^
  "  }" ^
  "} finally { $listener.Stop(); $listener.Close() }"
