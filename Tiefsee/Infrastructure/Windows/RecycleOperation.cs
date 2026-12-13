using System;
using System.IO;
using System.Runtime.InteropServices;

namespace Tiefsee;

public static class RecycleOperation {
    public sealed class NetworkRecycleUnavailableException : IOException {
        public NetworkRecycleUnavailableException() : base("Network locations cannot be safely moved to the local Recycle Bin.") { }
    }
    public sealed class RecycleUnavailableException : IOException {
        public RecycleUnavailableException() : base("The item cannot be moved to the Recycle Bin.") { }
    }
    public sealed class ItemInUseException : IOException {
        public ItemInUseException() : base("The item is in use.") { }
    }
    public static bool IsSharingViolation(int result) =>
        result == unchecked((int)0x80070020) || result == unchecked((int)0x80070021)
        || result == unchecked((int)0x80270027) || result == unchecked((int)0x80270028);
    public sealed class PermanentlyDeletedException : Exception {
        public PermanentlyDeletedException() : base("The item was permanently deleted after confirmation.") { }
    }
    [ComImport, Guid("947AAB5F-0A5C-4C13-B4D6-4BF7836FC9F8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileOperation {
        void Advise(IProgressSink sink, out uint cookie);
        void Unadvise(uint cookie);
        void SetOperationFlags(uint flags);
        void SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string message);
        void SetProgressDialog(IntPtr dialog);
        void SetProperties(IntPtr properties);
        void SetOwnerWindow(IntPtr owner);
        void ApplyPropertiesToItem(IntPtr item);
        void ApplyPropertiesToItems(IntPtr items);
        void RenameItem(IntPtr item, [MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr sink);
        void RenameItems(IntPtr items, [MarshalAs(UnmanagedType.LPWStr)] string name);
        void MoveItem(IntPtr item, IntPtr destination, [MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr sink);
        void MoveItems(IntPtr items, IntPtr destination);
        void CopyItem(IntPtr item, IntPtr destination, [MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr sink);
        void CopyItems(IntPtr items, IntPtr destination);
        void DeleteItem(IShellItem item, IProgressSink sink);
        void DeleteItems(IntPtr items);
        void NewItem(IntPtr destination, uint attributes, [MarshalAs(UnmanagedType.LPWStr)] string name, [MarshalAs(UnmanagedType.LPWStr)] string templateName, IntPtr sink);
        void PerformOperations();
        void GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);
    }
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem {
        void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, out IntPtr result);
        void GetParent(out IShellItem parent);
        void GetDisplayName(uint kind, out IntPtr name);
        void GetAttributes(uint mask, out uint attributes);
        void Compare(IShellItem other, uint hint, out int order);
    }
    [ComVisible(true), Guid("04B0F1A7-9490-44BC-96E1-4296A31252E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IProgressSink {
        [PreserveSig] int StartOperations();
        [PreserveSig] int FinishOperations(int result);
        [PreserveSig] int PreRenameItem(uint flags, IntPtr item, IntPtr name);
        [PreserveSig] int PostRenameItem(uint flags, IntPtr item, IntPtr name, int result, IntPtr newItem);
        [PreserveSig] int PreMoveItem(uint flags, IntPtr item, IntPtr destination, IntPtr name);
        [PreserveSig] int PostMoveItem(uint flags, IntPtr item, IntPtr destination, IntPtr name, int result, IntPtr newItem);
        [PreserveSig] int PreCopyItem(uint flags, IntPtr item, IntPtr destination, IntPtr name);
        [PreserveSig] int PostCopyItem(uint flags, IntPtr item, IntPtr destination, IntPtr name, int result, IntPtr newItem);
        [PreserveSig] int PreDeleteItem(uint flags, IntPtr item);
        [PreserveSig] int PostDeleteItem(uint flags, IntPtr item, int result, IShellItem newItem);
        [PreserveSig] int PreNewItem(uint flags, IntPtr destination, IntPtr name);
        [PreserveSig] int PostNewItem(uint flags, IntPtr destination, IntPtr name, IntPtr templateName, uint attributes, int result, IntPtr newItem);
        [PreserveSig] int UpdateProgress(uint total, uint completed);
        [PreserveSig] int ResetTimer();
        [PreserveSig] int PauseTimer();
        [PreserveSig] int ResumeTimer();
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public class Sink : IProgressSink {
        public string RecycledPath;
        public int Result = int.MinValue;
        public bool PermanentlyDeleted;
        public bool RecycleUnavailable;
        public int StartOperations() => 0;
        public int FinishOperations(int result) => 0;
        public int PreRenameItem(uint f, IntPtr i, IntPtr n) => 0;
        public int PostRenameItem(uint f, IntPtr i, IntPtr n, int r, IntPtr x) => 0;
        public int PreMoveItem(uint f, IntPtr i, IntPtr d, IntPtr n) => 0;
        public int PostMoveItem(uint f, IntPtr i, IntPtr d, IntPtr n, int r, IntPtr x) => 0;
        public int PreCopyItem(uint f, IntPtr i, IntPtr d, IntPtr n) => 0;
        public int PostCopyItem(uint f, IntPtr i, IntPtr d, IntPtr n, int r, IntPtr x) => 0;
        public int PreDeleteItem(uint f, IntPtr i) {
            // Shell 若未要求回收，取消此次操作，避免直接永久刪除。
            const uint recycleIfPossible = 0x80;
            if ((f & recycleIfPossible) != 0) return 0;
            RecycleUnavailable = true;
            return unchecked((int)0x80004004); // E_ABORT
        }
        public int PostDeleteItem(uint f, IntPtr i, int r, IShellItem x) {
            Result = r;
            PermanentlyDeleted = r >= 0 && x == null;
            if (x != null) {
                x.GetDisplayName(0x80028000, out IntPtr p);
                try { RecycledPath = Marshal.PtrToStringUni(p); }
                finally { Marshal.FreeCoTaskMem(p); }
            }
            return 0;
        }
        public int PreNewItem(uint f, IntPtr d, IntPtr n) => 0;
        public int PostNewItem(uint f, IntPtr d, IntPtr n, IntPtr t, uint a, int r, IntPtr x) => 0;
        public int UpdateProgress(uint t, uint c) => 0;
        public int ResetTimer() => 0;
        public int PauseTimer() => 0;
        public int ResumeTimer() => 0;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out IShellItem item);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern uint GetDriveType(string rootPathName);

    public static string Delete(string path) {
        // Shell 可在網路路徑上略過永久刪除警告。拒絕執行，讓使用者明確選擇永久刪除。
        string root = Path.GetPathRoot(Path.GetFullPath(path));
        if (root == null) throw new IOException("The source drive could not be determined.");
        if (root.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase)
            || (root.StartsWith(@"\\", StringComparison.Ordinal) && !root.StartsWith(@"\\?\", StringComparison.Ordinal)))
            throw new NetworkRecycleUnavailableException();
        uint driveType = GetDriveType(Path.EndsInDirectorySeparator(root) ? root : root + Path.DirectorySeparatorChar);
        if (driveType == 4) throw new NetworkRecycleUnavailableException();
        if (driveType == 0 || driveType == 1) throw new IOException("The source drive is unavailable.");
        var iid = typeof(IShellItem).GUID;
        SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out var item);
        var operation = (IFileOperation)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("3AD05575-8857-4850-9277-11B85BDB8E09")));
        var sink = new Sink();
        try {
            // 一般回收不重複詢問；無法回收時仍要求 Shell 顯示永久刪除警告。
            const uint recycleOnDelete = 0x00080000;
            const uint allowUndo = 0x0040;
            const uint silent = 0x0004;
            const uint noConfirmation = 0x0010;
            const uint noErrorUi = 0x0400;
            const uint warnIfPermanent = 0x4000;
            operation.SetOperationFlags(recycleOnDelete | allowUndo | silent | noConfirmation | noErrorUi | warnIfPermanent);
            operation.DeleteItem(item, sink);
            try { operation.PerformOperations(); }
            catch (COMException) when (sink.RecycleUnavailable) { throw new RecycleUnavailableException(); }
            catch (COMException e) when (IsSharingViolation(e.HResult) || IsSharingViolation(sink.Result)) { throw new ItemInUseException(); }
            operation.GetAnyOperationsAborted(out bool aborted);
            if (sink.RecycleUnavailable) throw new RecycleUnavailableException();
            if (IsSharingViolation(sink.Result)) throw new ItemInUseException();
            if (aborted || sink.Result < 0)
                throw new InvalidOperationException("Delete result=" + sink.Result + ", aborted=" + aborted + ", item=" + sink.RecycledPath);
            if (sink.PermanentlyDeleted) throw new PermanentlyDeletedException();
            if (String.IsNullOrEmpty(sink.RecycledPath))
                throw new InvalidOperationException("The recycled item could not be identified.");
            return sink.RecycledPath;
        } finally { Marshal.ReleaseComObject(operation); Marshal.ReleaseComObject(item); }
    }
}
