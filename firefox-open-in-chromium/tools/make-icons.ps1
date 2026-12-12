# Draws the extension icon as PNG files at the sizes the manifest uses.
# Run from the project folder:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
# The drawing: a rounded indigo tile with a white "open elsewhere" arrow.

Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\extension\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

foreach ($size in 32, 48, 64, 96, 128) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = $size / 128.0
  $radius = [single](28 * $s)
  $tile = New-RoundedPath 0 0 $size $size $radius
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF 0, 0),
    (New-Object System.Drawing.PointF $size, $size),
    [System.Drawing.Color]::FromArgb(255, 99, 88, 240),
    [System.Drawing.Color]::FromArgb(255, 59, 130, 246))
  $g.FillPath($grad, $tile)

  # Arrow: from lower-left, up to the top-right corner, with an arrowhead.
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([single](14 * $s))
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLine($pen, [single](40 * $s), [single](88 * $s), [single](88 * $s), [single](40 * $s))
  $g.DrawLine($pen, [single](56 * $s), [single](40 * $s), [single](88 * $s), [single](40 * $s))
  $g.DrawLine($pen, [single](88 * $s), [single](40 * $s), [single](88 * $s), [single](72 * $s))

  $file = Join-Path $outDir ("icon-{0}.png" -f $size)
  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  $pen.Dispose(); $grad.Dispose(); $tile.Dispose(); $g.Dispose(); $bmp.Dispose()
  Write-Output "Wrote $file"
}
