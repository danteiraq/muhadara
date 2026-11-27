# make-icons.ps1 — يُنشئ أيقونات PNG لتطبيق «مُحاضرة» دون اعتماد على حزم خارجية.
# التشغيل: npm run icons

param(
  [string]$OutDir = (Join-Path $PSScriptRoot '..\assets')
)

Add-Type -AssemblyName System.Drawing

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$radius) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $radius * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc(($x + $w - $d), $y, $d, $d, 270, 90)
  $path.AddArc(($x + $w - $d), ($y + $h - $d), $d, $d, 0, 90)
  $path.AddArc($x, ($y + $h - $d), $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Icon([int]$size, [string]$path, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $scale = $size / 512.0
  $dark = [System.Drawing.Color]::FromArgb(255, 11, 16, 38)
  $cyan = [System.Drawing.Color]::FromArgb(255, 34, 211, 238)
  $purple = [System.Drawing.Color]::FromArgb(255, 167, 139, 250)

  # الخلفية: تدرّج سماوي/بنفسجي. للأيقونة القابلة للقناع نملأ المربع بالكامل.
  $bgRect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bgRect, $cyan, $purple, [System.Drawing.Drawing2D.LinearGradientMode]::ForwardDiagonal
  )
  if ($maskable) {
    $g.FillRectangle($brush, $bgRect)
  } else {
    $outer = New-RoundedRect 0 0 $size $size ($size * 0.22)
    $g.FillPath($brush, $outer)
    $outer.Dispose()
  }
  $brush.Dispose()

  # إحداثيات الشعار داخل مساحة 512×512، مع تصغيره للأيقونة القابلة للقناع.
  $factor = if ($maskable) { 0.78 } else { 1.0 }
  function Conv([float]$v) {
    return [float]((256 + (($v - 256) * $factor)) * $scale)
  }

  $darkBrush = New-Object System.Drawing.SolidBrush($dark)
  $cyanBrush = New-Object System.Drawing.SolidBrush($cyan)

  # العمودان الجانبيان.
  foreach ($x in @(128, 296)) {
    $rx = Conv $x
    $ry = Conv 140
    $rw = 88 * $scale * $factor
    $rh = 196 * $scale * $factor
    $bar = New-RoundedRect $rx $ry $rw $rh (26 * $scale * $factor)
    $g.FillPath($darkBrush, $bar)
    $bar.Dispose()
  }

  # المثلث السفلي مع لمسة سماوية شفافة.
  $p1 = New-Object System.Drawing.PointF((Conv 212), (Conv 326))
  $p2 = New-Object System.Drawing.PointF((Conv 300), (Conv 326))
  $p3 = New-Object System.Drawing.PointF((Conv 256), (Conv 390))
  $points = @($p1, $p2, $p3)
  $g.FillPolygon($darkBrush, $points)
  $g.FillPolygon($cyanBrush, $points)

  $darkBrush.Dispose()
  $cyanBrush.Dispose()
  $g.Dispose()

  $dir = Split-Path -Parent $path
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "تم إنشاء: $path"
}

New-Icon 192 (Join-Path $OutDir 'icon-192.png') $false
New-Icon 512 (Join-Path $OutDir 'icon-512.png') $false
New-Icon 180 (Join-Path $OutDir 'icon-180.png') $false
New-Icon 512 (Join-Path $OutDir 'icon-maskable-512.png') $true
