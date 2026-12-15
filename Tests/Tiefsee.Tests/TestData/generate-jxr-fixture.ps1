# 使用 Windows WPF 內建的 WMP 編碼器產生 SDR JPEG XR 測試圖。
$taskFixtureDir = $PSScriptRoot
Add-Type -AssemblyName PresentationCore
$taskInput = [System.IO.File]::OpenRead((Join-Path $taskFixtureDir 'colors.png'))
try {
    $taskDecoder = [System.Windows.Media.Imaging.BitmapDecoder]::Create(
        $taskInput,
        [System.Windows.Media.Imaging.BitmapCreateOptions]::None,
        [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $taskEncoder = [System.Windows.Media.Imaging.WmpBitmapEncoder]::new()
    $taskEncoder.Frames.Add($taskDecoder.Frames[0])
    $taskOutput = [System.IO.File]::Create((Join-Path $taskFixtureDir 'colors.jxr'))
    try { $taskEncoder.Save($taskOutput) }
    finally { $taskOutput.Dispose() }
}
finally { $taskInput.Dispose() }
