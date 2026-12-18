using System.Runtime.InteropServices;

namespace Tiefsee;

/// <summary>透過 Windows UI Automation 查詢焦點控制項。</summary>
internal static class UiAutomationHelper {
    // UIA_ComboBoxControlTypeId、UIA_EditControlTypeId（UIAutomationClient.h）
    private const int ComboBoxControlType = 50003;
    private const int EditControlType = 50004;
    private static readonly Guid CUIAutomationClassId = new("ff48dba4-60ef-4201-aa87-54103eef594e");

    /// <summary>焦點位於輸入框或下拉式方塊時回傳 true；查詢失敗由呼叫端處理。</summary>
    internal static bool IsFocusedElementInput() {
        Type type = Type.GetTypeFromCLSID(CUIAutomationClassId, throwOnError: true);
        var automation = (IUIAutomation)Activator.CreateInstance(type);
        try {
            automation.GetFocusedElement(out var element);
            if (element == null) return false;
            try {
                element.GetCurrentControlType(out int controlType);
                return controlType == EditControlType || controlType == ComboBoxControlType;
            }
            finally { Marshal.ReleaseComObject(element); }
        }
        finally { Marshal.ReleaseComObject(automation); }
    }

    // 未使用的方法仍須依 Windows SDK 的 vtable 順序保留。
    [ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IUIAutomation {
        void CompareElements();
        void CompareRuntimeIds();
        void GetRootElement();
        void ElementFromHandle();
        void ElementFromPoint();
        void GetFocusedElement(out IUIAutomationElement element);
    }

    [ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IUIAutomationElement {
        void SetFocus();
        void GetRuntimeId();
        void FindFirst();
        void FindAll();
        void FindFirstBuildCache();
        void FindAllBuildCache();
        void BuildUpdatedCache();
        void GetCurrentPropertyValue();
        void GetCurrentPropertyValueEx();
        void GetCachedPropertyValue();
        void GetCachedPropertyValueEx();
        void GetCurrentPatternAs();
        void GetCachedPatternAs();
        void GetCurrentPattern();
        void GetCachedPattern();
        void GetCachedParent();
        void GetCachedChildren();
        void GetCurrentProcessId();
        void GetCurrentControlType(out int controlType);
    }
}
