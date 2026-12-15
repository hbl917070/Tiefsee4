# 以 Windows GDI+ 繪製自製色塊，再轉為可攜式 WMF。
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class TiefseeMetafileInterop {
    [DllImport("gdiplus.dll")]
    public static extern uint GdipEmfToWmfBits(IntPtr hemf, uint size, byte[] data, int mapMode, int flags);
    [DllImport("gdi32.dll")]
    public static extern bool DeleteEnhMetaFile(IntPtr hemf);
}
'@
$taskEmfPath = Join-Path ([System.IO.Path]::GetTempPath()) ('tiefsee-' + [Guid]::NewGuid().ToString('N') + '.emf')
$taskWmfPath = Join-Path $PSScriptRoot 'colors.wmf'
$taskSurface = [System.Drawing.Bitmap]::new(96, 64)
$taskGraphics = [System.Drawing.Graphics]::FromImage($taskSurface)
$taskHdc = $taskGraphics.GetHdc()
try {
    $taskMetafile = [System.Drawing.Imaging.Metafile]::new($taskEmfPath, $taskHdc,
        [System.Drawing.Rectangle]::new(0, 0, 96, 64),
        [System.Drawing.Imaging.MetafileFrameUnit]::Pixel,
        [System.Drawing.Imaging.EmfType]::EmfOnly)
}
finally { $taskGraphics.ReleaseHdc($taskHdc); $taskGraphics.Dispose(); $taskSurface.Dispose() }
try {
    $taskCanvas = [System.Drawing.Graphics]::FromImage($taskMetafile)
    try {
        $taskColors = @(@(240,30,20), @(20,220,40), @(30,50,230), @(230,210,30), @(20,200,210), @(210,30,180))
        for ($taskIndex = 0; $taskIndex -lt 6; $taskIndex++) {
            $taskColor = $taskColors[$taskIndex]
            $taskBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($taskColor[0], $taskColor[1], $taskColor[2]))
            try { $taskCanvas.FillRectangle($taskBrush, ($taskIndex % 3) * 32, [Math]::Floor($taskIndex / 3) * 32, 32, 32) }
            finally { $taskBrush.Dispose() }
        }
    }
    finally { $taskCanvas.Dispose() }
    $taskHandle = $taskMetafile.GetHenhmetafile()
    try {
        # IncludePlaceable 讓讀取器取得正確的邊界與解析度。
        $taskSize = [TiefseeMetafileInterop]::GdipEmfToWmfBits($taskHandle, 0, $null, 8, 1)
        if ($taskSize -eq 0) { throw '無法計算 WMF 大小' }
        $taskBytes = [byte[]]::new($taskSize)
        if ([TiefseeMetafileInterop]::GdipEmfToWmfBits($taskHandle, $taskSize, $taskBytes, 8, 1) -ne $taskSize) { throw 'WMF 轉換失敗' }
        [System.IO.File]::WriteAllBytes($taskWmfPath, $taskBytes)
    }
    finally { [void][TiefseeMetafileInterop]::DeleteEnhMetaFile($taskHandle) }
}
finally {
    $taskMetafile.Dispose()
    if ([System.IO.File]::Exists($taskEmfPath)) { [System.IO.File]::Delete($taskEmfPath) }
}
