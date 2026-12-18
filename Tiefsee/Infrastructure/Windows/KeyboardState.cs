using System.Runtime.InteropServices;

namespace Tiefsee;

/// <summary>
/// 查詢全域鍵盤按鍵狀態
/// </summary>
public static class KeyboardState {

    /// <summary>
    /// 判斷指定虛擬鍵目前是否處於按下狀態
    /// </summary>
    public static bool IsKeyDown(Keys key) {
        return (GetAsyncKeyState((int)key) & 0x8000) != 0;
    }

    /// <summary>
    /// 判斷目前是否按著任一修飾鍵（Ctrl、Shift、Alt）
    /// </summary>
    public static bool IsModifierKeyDown() {
        return IsKeyDown(Keys.ControlKey)
            || IsKeyDown(Keys.ShiftKey)
            || IsKeyDown(Keys.Menu);
    }

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);
}
