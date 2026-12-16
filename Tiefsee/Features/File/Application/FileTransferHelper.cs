using System.IO;

namespace Tiefsee;

/// <summary>複製或移動檔案，並依來源位置解析相對目標路徑。</summary>
internal static class FileTransferHelper {
    public static void Move(string sourceFileName, string destFileName) {
        string source = Path.GetFullPath(sourceFileName);
        string destination = ResolveDestinationPath(source, destFileName);
        EnsureDestinationDirectory(destination);
        File.Move(source, destination);
    }

    public static void Copy(string sourceFileName, string destFileName) {
        string source = Path.GetFullPath(sourceFileName);
        string destination = ResolveDestinationPath(source, destFileName);
        EnsureDestinationDirectory(destination);
        File.Copy(source, destination);
    }

    private static string ResolveDestinationPath(string sourceFileName, string destFileName) {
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

    // 僅在上一層已存在時建立目標資料夾，避免意外建立多層路徑。
    private static void EnsureDestinationDirectory(string destFileName) {
        string targetDir = Path.GetDirectoryName(destFileName);
        if (string.IsNullOrWhiteSpace(targetDir)) {
            throw new DirectoryNotFoundException("Destination directory not found.");
        }
        if (Directory.Exists(targetDir)) return;

        string parentDir = Path.GetDirectoryName(targetDir);
        if (string.IsNullOrWhiteSpace(parentDir) || Directory.Exists(parentDir) == false) {
            throw new DirectoryNotFoundException("Parent directory of destination does not exist.");
        }
        Directory.CreateDirectory(targetDir);
    }

    // Windows 的 D:sub 會依賴磁碟目前工作目錄，明確拒絕這類路徑。
    private static bool IsUnsupportedDriveRelativePath(string path) {
        if (OperatingSystem.IsWindows() == false) return false;
        return path.Length >= 2 && char.IsLetter(path[0]) && path[1] == ':'
            && Path.IsPathFullyQualified(path) == false;
    }
}
