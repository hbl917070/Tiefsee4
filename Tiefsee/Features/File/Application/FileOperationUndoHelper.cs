using System.IO;

namespace Tiefsee;

/// <summary>確認檔案身分後復原重新命名的檔案或資料夾。</summary>
internal static class FileOperationUndoHelper {
    public static FileIdentity.Value GetIdentity(string path) => FileIdentity.Read(path);

    public static void Undo(string currentPath, string originalPath, FileIdentity.Value identity, bool directory) {
        if (FileIdentity.Read(currentPath) != identity)
            throw new IOException("The item has changed or is no longer available.");
        if (File.Exists(originalPath) || Directory.Exists(originalPath)) {
            // Windows 的一般目錄不區分大小寫；只改大小寫時兩個路徑會指向同一項目。
            bool sameCaseInsensitivePath = string.Equals(currentPath, originalPath, StringComparison.OrdinalIgnoreCase);
            if (!sameCaseInsensitivePath || FileIdentity.Read(originalPath) != FileIdentity.Read(currentPath))
                throw new IOException("The original path already exists: " + originalPath);
        }
        if (directory) Directory.Move(currentPath, originalPath);
        else File.Move(currentPath, originalPath);
    }
}
