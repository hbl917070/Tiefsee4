using System.Diagnostics;
using System.Runtime.InteropServices;
using ComTypes = System.Runtime.InteropServices.ComTypes;

namespace Tiefsee;

/// <summary>
/// 透過 Shell COM 設定工作列 Jump List，避免依賴 WPF JumpList API。
/// </summary>
public static class JumpListService {
    private static readonly PropertyKey PKEY_Title = new(new Guid("F29F85E0-4FF9-1068-AB91-08002B27B3D9"), 2);

    public static bool ApplyCloseAllTask(bool includeCloseAllTask, string applicationPath, string workingDirectory, string iconPath) {
        if (string.IsNullOrWhiteSpace(applicationPath)) {
            return false;
        }

        ICustomDestinationList destinationList = null;
        IObjectCollection taskCollection = null;
        IShellLinkW taskLink = null;
        object removedItems = null;
        bool listStarted = false;
        bool succeeded = false;

        try {
            destinationList = (ICustomDestinationList)new CDestinationList();
            Guid objectArrayGuid = typeof(IObjectArray).GUID;
            destinationList.BeginList(out _, ref objectArrayGuid, out removedItems);
            listStarted = true;

            if (includeCloseAllTask) {
                taskCollection = (IObjectCollection)new CEnumerableObjectCollection();
                taskLink = (IShellLinkW)new CShellLink();
                taskLink.SetPath(applicationPath);
                taskLink.SetArguments("closeAll");
                taskLink.SetWorkingDirectory(workingDirectory);

                if (!string.IsNullOrWhiteSpace(iconPath)) {
                    taskLink.SetIconLocation(iconPath, 0);
                }

                var taskPropertyStore = (IPropertyStore)taskLink;
                var titleKey = PKEY_Title;
                using (var title = new PropVariant("Close All Tiefsee Windows")) {
                    taskPropertyStore.SetValue(ref titleKey, title);
                    taskPropertyStore.Commit();
                }

                taskCollection.AddObject(taskLink);
                destinationList.AddUserTasks((IObjectArray)taskCollection);
            }

            destinationList.CommitList();
            listStarted = false;
            succeeded = true;
        }
        catch (COMException ex) {
            Debug.WriteLine($"JumpList setup failed: 0x{ex.HResult:X8} {ex.Message}");
        }
        finally {
            if (listStarted) {
                try {
                    destinationList?.AbortList();
                }
                catch (COMException ex) {
                    Debug.WriteLine($"JumpList abort failed: 0x{ex.HResult:X8} {ex.Message}");
                }
            }
            ReleaseComObject(taskLink);
            ReleaseComObject(taskCollection);
            ReleaseComObject(removedItems);
            ReleaseComObject(destinationList);
        }

        return succeeded;
    }

    private static void ReleaseComObject(object comObject) {
        if (comObject != null && Marshal.IsComObject(comObject)) {
            Marshal.FinalReleaseComObject(comObject);
        }
    }

    [ComImport, Guid("77F10CF0-3DB5-4966-B520-B7C54FD35ED6")]
    private class CDestinationList { }

    [ComImport, Guid("2D3468C1-36A7-43B6-AC24-D3F02FD9607A")]
    private class CEnumerableObjectCollection { }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    private class CShellLink { }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("6332DEBF-87B5-4670-90C0-5E57B408A49E")]
    private interface ICustomDestinationList {
        void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void BeginList(out uint pcMinSlots, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppv);
        void AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string pszCategory, IObjectArray poa);
        void AppendKnownCategory(KNOWNDESTCATEGORY category);
        void AddUserTasks(IObjectArray poa);
        void CommitList();
        void GetRemovedDestinations(ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppv);
        void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void AbortList();
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("92CA9DCD-5622-4bba-A805-5E9F541BD8C9")]
    private interface IObjectArray {
        void GetCount(out uint cObjects);
        void GetAt(uint uiIndex, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppv);
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("5632B1A4-E38A-400a-928A-D4CD63230295")]
    private interface IObjectCollection {
        void GetCount(out uint cObjects);
        void GetAt(uint uiIndex, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppv);
        void AddObject([MarshalAs(UnmanagedType.Interface)] object punk);
        void AddFromArray(IObjectArray poaSource);
        void RemoveObject(uint uiIndex);
        void Clear();
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    private interface IShellLinkW {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] string pszFile, int cch, ref WIN32_FIND_DATAW pfd, uint fFlags);
        void GetIDList(out IntPtr ppidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] string pszName, int cch);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] string pszDir, int cch);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] string pszArgs, int cch);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
        void GetHotkey(out short pwHotkey);
        void SetHotkey(short wHotkey);
        void GetShowCmd(out int piShowCmd);
        void SetShowCmd(int iShowCmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int cch, out int piIcon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
        void Resolve(IntPtr hwnd, uint fFlags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    private interface IPropertyStore {
        void GetCount(out uint cProps);
        void GetAt(uint iProp, out PropertyKey pkey);
        void GetValue(ref PropertyKey key, [Out] PropVariant pv);
        void SetValue(ref PropertyKey key, [In] PropVariant pv);
        void Commit();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PropertyKey {
        private readonly Guid _formatId;
        private readonly int _propertyId;

        public PropertyKey(Guid formatId, int propertyId) {
            _formatId = formatId;
            _propertyId = propertyId;
        }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WIN32_FIND_DATAW {
        public uint dwFileAttributes;
        public ComTypes.FILETIME ftCreationTime;
        public ComTypes.FILETIME ftLastAccessTime;
        public ComTypes.FILETIME ftLastWriteTime;
        public uint nFileSizeHigh;
        public uint nFileSizeLow;
        public uint dwReserved0;
        public uint dwReserved1;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string cFileName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)]
        public string cAlternateFileName;
    }

    [StructLayout(LayoutKind.Explicit)]
    private sealed class PropVariant : IDisposable {
        [FieldOffset(0)]
        private ushort valueType;

        [FieldOffset(8)]
        private IntPtr ptr;

        public PropVariant(string value) {
            valueType = (ushort)VarEnum.VT_LPWSTR;
            ptr = Marshal.StringToCoTaskMemUni(value);
        }

        ~PropVariant() {
            Dispose();
        }

        public void Dispose() {
            PropVariantClear(this);
            GC.SuppressFinalize(this);
        }
    }

    [DllImport("Ole32.dll")]
    private static extern int PropVariantClear([In, Out] PropVariant pvar);

    private enum KNOWNDESTCATEGORY {
        KDC_FREQUENT = 1,
        KDC_RECENT = 2
    }
}
