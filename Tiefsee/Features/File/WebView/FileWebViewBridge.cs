using Microsoft.VisualBasic.FileIO;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Tiefsee;

[ComVisible(true)]
public class FileWebViewBridge {

    WebWindow M;
    private readonly TempFileHelper _tempFileHelper = new();
    private readonly FileShellHelper _fileShellHelper = new();
    private readonly FileOpenDialogHelper _fileOpenDialogHelper = new();
    private readonly FileDragDropHelper _fileDragDropHelper = new();
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, Task<string>> _undoTasks = new();

    /// <summary>
    /// 建立檔案相關的 WebView bridge
    /// </summary>
    public FileWebViewBridge(WebWindow m) {
        this.M = m;
    }

    /// <summary>
    /// 檢查檔案是否為二進制檔
    /// </summary>
    public bool IsBinary(string filePath, int requiredConsecutiveNul = 1) {
        return FileInfoHelper.IsBinary(filePath, requiredConsecutiveNul);
    }

    /// <summary>
    /// 將 Base64 儲存至暫存資料夾 tempDirWebFile，並回傳路徑
    /// </summary>
    /// <param name="base64"></param>
    /// <param name="extension"> 副檔名 </param>
    /// <returns></returns>
    public string Base64ToTempFile(string base64, string extension) {
        return _tempFileHelper.Base64ToTempFile(base64, extension);
    }

    /// <summary>
    /// 取得基本檔案資訊
    /// </summary>
    public string GetFileInfo2(string path) {
        try {
            FileInfo2 info = FileInfoHelper.GetFileInfo2(path);
            return JsonSerializer.Serialize(ApiResponse<FileInfo2>.Success(info));
        }
        catch (Exception exception) {
            // bridge 沒有 HTTP status，改以 failed envelope 傳遞錯誤，讓前端 parser 統一拋出例外。
            Console.Error.WriteLine($"[WebView API] {exception}");
            var error = ApiErrorMapper.Map(exception);
            return JsonSerializer.Serialize(ApiResponse<FileInfo2>.Failure(error.ErrorCode, error.Message));
        }
    }

    /// <summary>
    /// 取得作業系統所在的槽，例如 「C:\」
    /// </summary>
    /// <returns></returns>
    public string GetSystemRoot() {
        return _fileShellHelper.GetSystemRoot();
    }

    /// <summary>
    /// 在檔案總管顯示檔案
    /// </summary>
    /// <param name="path"></param>
    public void ShowOnExplorer(string path) {
        _fileShellHelper.ShowOnExplorer(path);
    }

    /// <summary>
    /// 開啟 選擇檔案 的視窗
    /// </summary>
    /// <param name="Multiselect"> 是否允許多選，false表示單選 </param>
    /// <param name="Filter"> 檔案類型。 abc(*.png)|*.png|All files (*.*)|*.* </param>
    /// <param name="Title"> 視窗標題 </param>
    /// <returns></returns>
    public string[] OpenFileDialog(bool Multiselect, string Filter, string Title) {
        return _fileOpenDialogHelper.OpenFileDialog(Multiselect, Filter, Title);
    }

    /// <summary>開啟資料夾選擇視窗。</summary>
    public string SelectFolderDialog(string title) {
        return _fileOpenDialogHelper.SelectFolderDialog(title);
    }

    /// <summary>
    /// 快速拖曳 (拖出檔案
    /// </summary>
    public void DragDropFile(string path) {
        _fileDragDropHelper.DragDropFile(M, path);
    }

    /// <summary>
    /// 顯示檔案原生右鍵選單
    /// </summary>
    /// <param name="path"> 檔案路徑 </param>
    /// <param name="followMouse"> true=顯示於游標旁邊、false=視窗左上角 </param>
    public void ShowContextMenu(string path, bool followMouse) {
        _fileShellHelper.ShowContextMenu(M, path, followMouse);
    }

    /// <summary>
    /// 列印文件
    /// </summary>
    public void PrintFile(string path) {
        _fileShellHelper.PrintFile(path);
    }

    /// <summary>
    /// 取得文字資料
    /// </summary>
    public string GetText(string path) {
        return FileInfoHelper.GetText(path);
    }

    /// <summary>
    /// 儲存文字資料
    /// </summary>
    public void SetText(string path, string text) {
        FileInfoHelper.SetText(path, text);
    }

    /// <summary>
    ///
    /// </summary>
    public FileInfo GetFileInfo(string path) {
        return new FileInfo(path);
    }

    /// <summary>
    /// 判斷指定的檔案是否存在
    /// </summary>
    public bool Exists(string path) {
        return File.Exists(path);
    }

    /// <summary>
    /// 刪除檔案
    /// </summary>
    public string Delete(string path) {
        //if (File.Exists(path) == false) { return false; }
        try {
            File.Delete(path);
        }
        catch (Exception e) {
            return e.Message;
        }
        return "";
    }

    /// <summary>
    /// 檔案移到資源回收桶
    /// </summary>
    public string MoveToRecycle(string path) {
        //if (File.Exists(path) == false) { return false; }
        try {
            FileSystem.DeleteFile(
                path,
                UIOption.OnlyErrorDialogs,
                RecycleOption.SendToRecycleBin
            );
        }
        catch (Exception e) {
            return e.Message;
        }
        return "";
    }

    /// <summary>在背景將檔案或資料夾移至回收筒，回傳供 PollUndoTask 使用的工作 ID。</summary>
    /// <remarks>
    /// 完成後 value 是 JSON：成功時 item 為回收項目的解析路徑；失敗時 error 或 errorCode 說明原因。
    /// permanentlyDeleted 為 true 時沒有可還原的項目，呼叫端須清除復原紀錄。
    /// </remarks>
    public string RecycleForUndo(string path) {
        return StartUndoTask(() => RecycleForUndoCore(path));
    }

    private static string RecycleForUndoCore(string path) {
        try {
            string item = RecycleOperation.Delete(path);
            return JsonSerializer.Serialize(new { item, error = "", permanentlyDeleted = false });
        } catch (RecycleOperation.PermanentlyDeletedException) {
            return JsonSerializer.Serialize(new { item = "", error = "", permanentlyDeleted = true });
        } catch (RecycleOperation.NetworkRecycleUnavailableException) {
            return JsonSerializer.Serialize(new { item = "", error = "", errorCode = "networkRecycleUnavailable", permanentlyDeleted = false });
        } catch (RecycleOperation.RecycleUnavailableException) {
            return JsonSerializer.Serialize(new { item = "", error = "", errorCode = "recycleUnavailable", permanentlyDeleted = false });
        } catch (RecycleOperation.ItemInUseException) {
            return JsonSerializer.Serialize(new { item = "", error = "", errorCode = "itemInUse", permanentlyDeleted = false });
        } catch (Exception e) {
            return JsonSerializer.Serialize(new { item = "", error = e.Message, permanentlyDeleted = false });
        }
    }

    /// <summary>在背景還原指定的回收項目，回傳供 PollUndoTask 使用的工作 ID。</summary>
    /// <param name="itemPath">RecycleForUndo 回傳的回收項目解析路徑。</param>
    /// <param name="originalPath">原始路徑；用於檢查衝突與還原結果。</param>
    /// <remarks>完成後 value 為空字串表示成功，非空字串為錯誤訊息。</remarks>
    public string RestoreRecycleItem(string itemPath, string originalPath) {
        return StartUndoTask(() => RestoreRecycleItemCore(itemPath, originalPath));
    }

    private string StartUndoTask(Func<string> action) {
        string id = Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() => {
            try { completion.SetResult(action()); }
            catch (Exception e) { completion.SetException(e); }
        }) { IsBackground = true };
        // IFileOperation 需要 STA；ThreadPool 的執行緒為 MTA。
        thread.SetApartmentState(ApartmentState.STA);
        _undoTasks[id] = completion.Task;
        try { thread.Start(); }
        catch { _undoTasks.TryRemove(id, out _); throw; }
        return id;
    }

    /// <summary>查詢背景工作；回傳 JSON 的 done、value、error，完成後移除工作，結果只能取得一次。</summary>
    public string PollUndoTask(string id) {
        if (!_undoTasks.TryGetValue(id, out var task)) return JsonSerializer.Serialize(new { done = true, value = "", error = "Unknown operation" });
        if (!task.IsCompleted) return JsonSerializer.Serialize(new { done = false, value = "", error = "" });
        _undoTasks.TryRemove(id, out _);
        try { return JsonSerializer.Serialize(new { done = true, value = task.GetAwaiter().GetResult(), error = "" }); }
        catch (Exception e) { return JsonSerializer.Serialize(new { done = true, value = "", error = e.Message }); }
    }

    private static string RestoreRecycleItemCore(string itemPath, string originalPath) {
        object shell = null;
        object folder = null;
        object items = null;
        try {
            if (File.Exists(originalPath) || Directory.Exists(originalPath)) {
                throw new IOException("The original path already exists: " + originalPath);
            }
            shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
            folder = ((dynamic)shell).NameSpace(10);
            items = ((dynamic)folder).Items();
            bool found = false;
            foreach (object entry in (System.Collections.IEnumerable)items) {
                try {
                    dynamic candidate = entry;
                    if (string.Equals((string)candidate.Path, itemPath, StringComparison.OrdinalIgnoreCase)) {
                        candidate.InvokeVerb("undelete");
                        found = true;
                        break;
                    }
                } finally {
                    if (Marshal.IsComObject(entry)) Marshal.ReleaseComObject(entry);
                }
            }
            if (!found) throw new IOException("The recycle bin item is no longer available.");
            if (!File.Exists(originalPath) && !Directory.Exists(originalPath)) {
                throw new IOException("The item was not restored to its original path.");
            }
            return "";
        } catch (Exception e) {
            return e.Message;
        } finally {
            if (items != null && Marshal.IsComObject(items)) Marshal.ReleaseComObject(items);
            if (folder != null && Marshal.IsComObject(folder)) Marshal.ReleaseComObject(folder);
            if (shell != null && Marshal.IsComObject(shell)) Marshal.ReleaseComObject(shell);
        }
    }

    /// <summary>取得重新命名後項目的身分 JSON；無法取得時回傳空字串，不應建立復原紀錄。</summary>
    public string GetUndoIdentity(string path) {
        try { return JsonSerializer.Serialize(FileIdentity.Read(path)); }
        catch { return ""; }
    }

    /// <summary>核對項目身分與原路徑後復原名稱；成功回傳空字串，失敗回傳錯誤訊息。</summary>
    /// <remarks>項目被佔用時回傳特殊代碼 __item_in_use__，由前端轉為本地化訊息。</remarks>
    public string UndoRename(string currentPath, string originalPath, string identity, bool directory) {
        try {
            if (identity == "" || JsonSerializer.Serialize(FileIdentity.Read(currentPath)) != identity)
                throw new IOException("The item has changed or is no longer available.");
            if (File.Exists(originalPath) || Directory.Exists(originalPath)) {
                // Windows 的一般目錄不區分大小寫；只改大小寫時兩個路徑會指向同一項目。
                bool sameCaseInsensitivePath = string.Equals(currentPath, originalPath, StringComparison.OrdinalIgnoreCase);
                if (!sameCaseInsensitivePath || FileIdentity.Read(originalPath) != FileIdentity.Read(currentPath))
                    throw new IOException("The original path already exists: " + originalPath);
            }
            if (directory) Directory.Move(currentPath, originalPath);
            else File.Move(currentPath, originalPath);
            return "";
        } catch (Exception e) { return RecycleOperation.IsSharingViolation(e.HResult) ? "__item_in_use__" : e.Message; }
    }

    /// <summary>
    /// 移動檔案到新位置
    /// </summary>
    public string Move(string sourceFileName, string destFileName) {
        try {
            string resolvedSourceFileName = Path.GetFullPath(sourceFileName);
            string resolvedDestFileName = ResolveDestinationPath(resolvedSourceFileName, destFileName);
            EnsureDestinationDirectory(resolvedDestFileName);
            File.Move(resolvedSourceFileName, resolvedDestFileName);
        }
        catch (Exception e) {
            return e.Message;
        }
        return "";
    }

    /// <summary>
    /// 複製檔案到新位置
    /// </summary>
    public string Copy(string sourceFileName, string destFileName) {
        try {
            string resolvedSourceFileName = Path.GetFullPath(sourceFileName);
            string resolvedDestFileName = ResolveDestinationPath(resolvedSourceFileName, destFileName);
            EnsureDestinationDirectory(resolvedDestFileName);
            File.Copy(resolvedSourceFileName, resolvedDestFileName);
        }
        catch (Exception e) {
            return e.Message;
        }
        return "";
    }

    /// <summary>
    /// 解析目標路徑。若為相對路徑，則相對於來源檔案所在資料夾
    /// </summary>
    private string ResolveDestinationPath(string sourceFileName, string destFileName) {
        if (string.IsNullOrWhiteSpace(destFileName)) {
            throw new ArgumentException("Destination path is empty.");
        }

        string normalizedDestFileName = destFileName.Trim().Replace('/', '\\');
        if (IsUnsupportedDriveRelativePath(normalizedDestFileName)) {
            throw new ArgumentException("Drive-relative paths like D:sub are not supported.");
        }

        if (Path.IsPathFullyQualified(normalizedDestFileName) == false) {
            string sourceDir = Path.GetDirectoryName(sourceFileName)
                ?? throw new DirectoryNotFoundException("Source directory not found.");
            normalizedDestFileName = normalizedDestFileName.TrimStart('\\');
            normalizedDestFileName = Path.Combine(sourceDir, normalizedDestFileName);
        }

        return Path.GetFullPath(normalizedDestFileName);
    }

    /// <summary>
    /// 確保目標檔案的資料夾存在
    /// 若目標資料夾不存在，僅在上一層存在時自動建立
    /// </summary>
    private void EnsureDestinationDirectory(string destFileName) {
        string targetDir = Path.GetDirectoryName(destFileName);
        if (string.IsNullOrWhiteSpace(targetDir)) {
            throw new DirectoryNotFoundException("Destination directory not found.");
        }
        if (Directory.Exists(targetDir)) {
            return;
        }

        string parentDir = Path.GetDirectoryName(targetDir);
        if (string.IsNullOrWhiteSpace(parentDir) || Directory.Exists(parentDir) == false) {
            throw new DirectoryNotFoundException("Parent directory of destination does not exist.");
        }

        Directory.CreateDirectory(targetDir);
    }

    /// <summary>
    /// Windows 的 D:sub 是合法的 drive-relative path，不是完整絕對路徑。
    /// 這種格式會依賴磁碟目前工作目錄，結果不夠直覺，因此在這裡明確拒絕。
    /// 其他情況盡量交由 Path 的內建判斷處理。
    /// </summary>
    private bool IsUnsupportedDriveRelativePath(string path) {
        if (OperatingSystem.IsWindows() == false) {
            return false;
        }

        return path.Length >= 2
            && char.IsLetter(path[0])
            && path[1] == ':'
            && Path.IsPathFullyQualified(path) == false;
    }

    /// <summary>
    ///
    /// </summary>
    long ToUnix(DateTime time) {
        return FileInfoHelper.ToUnix(time);
    }

    /// <summary>
    /// 取得檔案的建立時間
    /// </summary>
    public long GetCreationTimeUtc(string path) {
        return FileInfoHelper.GetCreationTimeUtc(path);
    }

    /// <summary>
    /// 傳回指定檔案或目錄上次被寫入的日期和時間
    /// </summary>
    public long GetLastWriteTimeUtc(string path) {
        return FileInfoHelper.GetLastWriteTimeUtc(path);
    }

}
