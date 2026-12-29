Add-Type -AssemblyName System.Drawing

$srcPath = Join-Path (Get-Location) "public\assets\1.ico"
$destPath = Join-Path (Get-Location) "public\assets\1.ico"

# Read existing 1.ico
$icoFileStream = [System.IO.File]::OpenRead($srcPath)
$origIcon = New-Object System.Drawing.Icon($icoFileStream)
$sourceBmp = $origIcon.ToBitmap()
$origIcon.Dispose()
$icoFileStream.Dispose()

Write-Host "Original 1.ico dimensions: $($sourceBmp.Width) x $($sourceBmp.Height)"

$sizes = @(256, 128, 64, 48, 32, 16)
$pngBytesList = @()

foreach ($sz in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap($sz, $sz)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($sourceBmp, 0, 0, $sz, $sz)
    $g.Dispose()

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBytesList += ,$ms.ToArray()
    $ms.Dispose()
    $bmp.Dispose()
}

$sourceBmp.Dispose()

# Create multi-res ICO with 256, 128, 64, 48, 32, 16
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

    $writer.Write($wByte)
    $writer.Write($hByte)
    $writer.Write([byte]0)
    $writer.Write([byte]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$bytes.Length)
    $writer.Write([uint32]$offset)
    $offset += $bytes.Length
}

foreach ($bytes in $pngBytesList) {
    $writer.Write($bytes)
}

$writer.Flush()
[System.IO.File]::WriteAllBytes($destPath, $icoStream.ToArray())
$writer.Dispose()
$icoStream.Dispose()

Write-Host "Multi-resolution 1.ico generated successfully at $destPath"

