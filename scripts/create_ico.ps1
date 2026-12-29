Add-Type -AssemblyName System.Drawing

$sourcePath = (Resolve-Path "public\assets\logo.png").Path
$destPath = Join-Path (Get-Location) "public\assets\icon.ico"
$src = [System.Drawing.Image]::FromFile($sourcePath)

$sizes = @(256, 128, 64, 48, 32, 16)
$pngBytesList = @()

foreach ($sz in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap($sz, $sz)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($src, 0, 0, $sz, $sz)
    $g.Dispose()

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBytesList += ,$ms.ToArray()
    $ms.Dispose()
    $bmp.Dispose()
}
$src.Dispose()

# Build ICO Binary Header
# ICONDIR: 0..1 (reserved=0), 2..3 (type=1), 4..5 (count)
$icoStream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($icoStream)

$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$sizes.Count)

$offset = 6 + ($sizes.Count * 16)

for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]
    $bytes = $pngBytesList[$i]
    $wByte = if ($sz -eq 256) { [byte]0 } else { [byte]$sz }
    $hByte = if ($sz -eq 256) { [byte]0 } else { [byte]$sz }

    $writer.Write($wByte) # Width
    $writer.Write($hByte) # Height
    $writer.Write([byte]0) # Color palette count
    $writer.Write([byte]0) # Reserved
    $writer.Write([uint16]1) # Color planes
    $writer.Write([uint16]32) # Bits per pixel
    $writer.Write([uint32]$bytes.Length) # Image data size
    $writer.Write([uint32]$offset) # Offset
    $offset += $bytes.Length
}

foreach ($bytes in $pngBytesList) {
    $writer.Write($bytes)
}

$writer.Flush()
[System.IO.File]::WriteAllBytes($destPath, $icoStream.ToArray())
$writer.Dispose()
$icoStream.Dispose()

Write-Host "Successfully generated multi-res icon.ico ($destPath) with sizes: 256, 128, 64, 48, 32, 16"

