using FileDirectory.Models;

namespace FileDirectory.Services;

/// <summary>
/// Core service for all file-system operations.
///
/// Security model: every public method accepts a *relative* path string that
/// comes from the client. ResolvePath() converts it to an absolute path and
/// immediately rejects anything that would escape the configured HomeDirectory.
/// This prevents path-traversal attacks (e.g. "../../etc/passwd").
///
/// HomeDirectory is read once from configuration at startup and stored as a
/// normalised, canonical absolute path so comparisons are reliable across
/// platforms.
/// </summary>
public class FileSystemService
{
    private readonly string _homeDirectory;
    private readonly ILogger<FileSystemService> _logger;

    public FileSystemService(IConfiguration config, ILogger<FileSystemService> logger)
    {
        var configured = config["FileDirectory:HomeDirectory"]
            ?? Directory.GetCurrentDirectory();

        // Path.GetFullPath resolves symlinks and removes any trailing separators,
        // giving us a stable base for prefix comparisons later.
        _homeDirectory = Path.GetFullPath(configured);
        _logger = logger;
    }

    // ── Path helpers ──────────────────────────────────────────────────────────

    /// <summary>
    /// Converts a client-supplied relative path to an absolute path and
    /// validates that it stays within HomeDirectory.
    /// Throws UnauthorizedAccessException for any attempt to escape the root.
    /// </summary>
    private string ResolvePath(string? relativePath)
    {
        var normalised = relativePath?.Trim().TrimStart('/', '\\') ?? string.Empty;

        // Path.GetFullPath collapses ".." segments, so we can safely check the result.
        var fullPath = Path.GetFullPath(Path.Combine(_homeDirectory, normalised));

        // Require the resolved path to be the home dir itself, or a child of it.
        var isRoot = fullPath.Equals(_homeDirectory, StringComparison.OrdinalIgnoreCase);
        var isChild = fullPath.StartsWith(
            _homeDirectory + Path.DirectorySeparatorChar,
            StringComparison.OrdinalIgnoreCase);

        if (!isRoot && !isChild)
            throw new UnauthorizedAccessException(
                $"Path '{relativePath}' escapes the allowed root directory.");

        return fullPath;
    }

    /// <summary>
    /// Converts an absolute path back to a relative path (relative to HomeDirectory).
    /// Always uses forward slashes so the output is valid in URLs on any OS.
    /// </summary>
    private string ToRelative(string absolutePath)
        => Path.GetRelativePath(_homeDirectory, absolutePath).Replace('\\', '/');

    // ── Browse ────────────────────────────────────────────────────────────────

    /// <summary>
    /// Returns the immediate contents of a directory: its files and
    /// subdirectories, plus aggregate stats.
    ///
    /// We enumerate with DirectoryInfo rather than the static Directory methods
    /// so we get FileInfo/DirectoryInfo objects and avoid a second stat call
    /// per entry to read sizes and timestamps.
    /// </summary>
    public DirectoryContents GetDirectoryContents(string? relativePath)
    {
        var fullPath = ResolvePath(relativePath);

        if (!Directory.Exists(fullPath))
            throw new DirectoryNotFoundException("Directory not found.");

        var dirInfo = new DirectoryInfo(fullPath);
        var entries = new List<FileSystemEntry>();

        foreach (var dir in dirInfo.EnumerateDirectories())
            entries.Add(BuildDirectoryEntry(dir));

        foreach (var file in dirInfo.EnumerateFiles())
            entries.Add(BuildFileEntry(file));

        // Stats are computed from the already-collected entries — no extra I/O.
        long totalSize = entries.Where(e => e.Type == "file").Sum(e => e.Size ?? 0);

        return new DirectoryContents(
            Path: relativePath?.Trim('/') ?? string.Empty,
            Entries: entries,
            Stats: new DirectoryStats(
                TotalFiles: entries.Count(e => e.Type == "file"),
                TotalFolders: entries.Count(e => e.Type == "directory"),
                TotalSize: totalSize));
    }

    // ── Search ────────────────────────────────────────────────────────────────

    /// <summary>
    /// Directories that are always skipped during recursive search.
    /// These are dependency caches, build artefacts, and VCS metadata that
    /// (a) are typically huge, (b) are generated/restored rather than authored,
    /// and (c) are the main source of duplicate-looking results when multiple
    /// projects share the same root (e.g. every project has its own node_modules).
    /// </summary>
    private static readonly HashSet<string> SearchSkipDirs =
        new(StringComparer.OrdinalIgnoreCase)
        {
            "node_modules", ".git", ".svn", ".hg",
            "bin", "obj",           // .NET build output
            ".next", "dist", "out", "build",    // JS/TS build output
            ".nuget", ".gradle", ".m2",          // package caches
            "__pycache__", ".venv", "venv",      // Python
            ".cache", ".tmp"
        };

    /// <summary>
    /// Recursively searches for files/directories whose names contain the query
    /// string (case-insensitive). Starts from the given base path.
    ///
    /// A maxResults cap prevents runaway searches on very large trees and keeps
    /// the response size predictable. The client should display a "showing first N
    /// results" message when the cap is hit.
    /// </summary>
    public IEnumerable<FileSystemEntry> SearchFiles(string query, string? basePath)
    {
        var fullPath = ResolvePath(basePath);
        var results  = new List<FileSystemEntry>();
        SearchRecursive(fullPath, query.ToLowerInvariant(), results, maxResults: 500);
        return results;
    }

    /// <summary>
    /// Depth-first recursive search. We catch UnauthorizedAccessException per
    /// directory so an inaccessible folder doesn't abort the entire search.
    /// Directories listed in SearchSkipDirs are not descended into.
    /// </summary>
    private void SearchRecursive(
        string directory, string query, List<FileSystemEntry> results, int maxResults)
    {
        if (results.Count >= maxResults) return;

        try
        {
            var dirInfo = new DirectoryInfo(directory);

            foreach (var dir in dirInfo.EnumerateDirectories())
            {
                if (results.Count >= maxResults) return;

                // Skip dependency/build/VCS directories — they are generated,
                // not authored, and cause hundreds of duplicate-looking results.
                if (SearchSkipDirs.Contains(dir.Name)) continue;

                if (dir.Name.Contains(query, StringComparison.OrdinalIgnoreCase))
                    results.Add(BuildDirectoryEntry(dir));

                // Always recurse even if the directory itself matched, so we
                // also find matching items inside it.
                SearchRecursive(dir.FullName, query, results, maxResults);
            }

            foreach (var file in dirInfo.EnumerateFiles())
            {
                if (results.Count >= maxResults) return;

                if (file.Name.Contains(query, StringComparison.OrdinalIgnoreCase))
                    results.Add(BuildFileEntry(file));
            }
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogDebug("Skipping inaccessible directory: {Message}", ex.Message);
        }
    }

    // ── Download ──────────────────────────────────────────────────────────────

    /// <summary>
    /// Opens a read-only stream for the requested file and returns it alongside
    /// a suitable MIME content type and the file's display name.
    ///
    /// The caller (controller) is responsible for disposing the stream once
    /// the response has been sent. ASP.NET Core's FileStreamResult handles
    /// this automatically.
    /// </summary>
    public (Stream stream, string contentType, string fileName) GetFileForDownload(string relativePath)
    {
        var fullPath = ResolvePath(relativePath);

        if (!File.Exists(fullPath))
            throw new FileNotFoundException("File not found.");

        var contentType = GetContentType(Path.GetExtension(fullPath));
        return (File.OpenRead(fullPath), contentType, Path.GetFileName(fullPath));
    }

    // ── Upload ────────────────────────────────────────────────────────────────

    /// <summary>
    /// Saves an uploaded file into the specified directory.
    /// Path.GetFileName on the client-supplied filename strips any directory
    /// component the browser might include, preventing write-outside-target attacks.
    /// </summary>
    public async Task SaveUploadedFileAsync(IFormFile file, string relativePath)
    {
        var directoryPath = ResolvePath(relativePath);
        Directory.CreateDirectory(directoryPath);

        var safeFileName = Path.GetFileName(file.FileName);
        var targetPath = Path.Combine(directoryPath, safeFileName);

        await using var stream = File.Create(targetPath);
        await file.CopyToAsync(stream);
    }

    // ── Create Directory ──────────────────────────────────────────────────────

    /// <summary>
    /// Creates a new subdirectory inside the given parent directory.
    /// The folder name is sanitised with GetFileName so a name like
    /// "../../evil" cannot escape the intended parent.
    /// Throws if a file or folder with that name already exists.
    /// </summary>
    public void CreateDirectory(string parentRelativePath, string folderName)
    {
        var parentPath = ResolvePath(parentRelativePath);

        // GetFileName strips any directory separators embedded in the name,
        // preventing a name like "foo/../../bar" from escaping the parent.
        var safeName = Path.GetFileName(folderName.Trim());

        if (string.IsNullOrWhiteSpace(safeName))
            throw new ArgumentException("Folder name cannot be empty.");

        var newPath = Path.Combine(parentPath, safeName);

        if (Directory.Exists(newPath) || File.Exists(newPath))
            throw new InvalidOperationException($"An item named '{safeName}' already exists.");

        Directory.CreateDirectory(newPath);
    }

    // ── Delete ────────────────────────────────────────────────────────────────

    /// <summary>
    /// Deletes a file or recursively deletes a directory.
    /// We check existence before acting so the error message is meaningful
    /// rather than letting the runtime throw a cryptic exception.
    /// </summary>
    public void Delete(string relativePath)
    {
        var fullPath = ResolvePath(relativePath);

        if (Directory.Exists(fullPath))
            Directory.Delete(fullPath, recursive: true);
        else if (File.Exists(fullPath))
            File.Delete(fullPath);
        else
            throw new FileNotFoundException("Path not found.");
    }

    // ── Move ──────────────────────────────────────────────────────────────────

    /// <summary>
    /// Moves a file or directory. If an item with the same name already exists
    /// at the destination the name is deduplicated by appending " (1)", " (2)", …
    /// before the extension — matching the behaviour of Copy and macOS Finder.
    /// Returns the relative path of the item at its final location.
    /// </summary>
    public string Move(string sourcePath, string destinationPath)
    {
        var src = ResolvePath(sourcePath);
        var dst = ResolvePath(destinationPath);

        dst = GetUniqueDestinationPath(dst);

        if (Directory.Exists(src))
            Directory.Move(src, dst);
        else if (File.Exists(src))
            File.Move(src, dst, overwrite: false);
        else
            throw new FileNotFoundException("Source path not found.");

        return ToRelative(dst);
    }

    // ── Copy ──────────────────────────────────────────────────────────────────

    /// <summary>
    /// Copies a file or recursively copies a directory.
    /// If the destination already exists the name is deduplicated by appending
    /// " (1)", " (2)", … before the extension — matching the behaviour of
    /// macOS Finder and Windows Explorer.
    /// Returns the relative path of the item that was actually created so the
    /// client can display the correct name in its confirmation toast.
    /// </summary>
    public string Copy(string sourcePath, string destinationPath)
    {
        var src = ResolvePath(sourcePath);
        var dst = ResolvePath(destinationPath);

        // Pick a unique destination path so we never overwrite anything.
        dst = GetUniqueDestinationPath(dst);

        if (Directory.Exists(src))
            CopyDirectory(src, dst);
        else if (File.Exists(src))
            File.Copy(src, dst, overwrite: false);
        else
            throw new FileNotFoundException("Source path not found.");

        return ToRelative(dst);
    }

    /// <summary>
    /// Returns a path that does not yet exist on disk.
    /// If <paramref name="dst"/> is free it is returned unchanged; otherwise
    /// the stem is suffixed with " (n)" (incrementing n) until a free slot is found.
    ///
    /// Examples:
    ///   report.pdf        → report (1).pdf → report (2).pdf …
    ///   my-folder         → my-folder (1)  → my-folder (2) …
    /// </summary>
    private static string GetUniqueDestinationPath(string dst)
    {
        if (!File.Exists(dst) && !Directory.Exists(dst))
            return dst;

        var dir  = Path.GetDirectoryName(dst) ?? string.Empty;
        var stem = Path.GetFileNameWithoutExtension(dst);
        var ext  = Path.GetExtension(dst); // includes the leading dot, e.g. ".pdf"

        for (var i = 1; ; i++)
        {
            var candidate = Path.Combine(dir, $"{stem} ({i}){ext}");
            if (!File.Exists(candidate) && !Directory.Exists(candidate))
                return candidate;
        }
    }

    /// <summary>
    /// Recursively copies a directory tree, preserving the folder structure.
    /// Directory.CreateDirectory is safe to call on an existing path — it's a no-op.
    /// Files inside the directory that collide are deduplicated individually.
    /// </summary>
    private static void CopyDirectory(string source, string destination)
    {
        Directory.CreateDirectory(destination);

        foreach (var file in Directory.EnumerateFiles(source))
        {
            var target = GetUniqueDestinationPath(
                Path.Combine(destination, Path.GetFileName(file)));
            File.Copy(file, target, overwrite: false);
        }

        foreach (var dir in Directory.EnumerateDirectories(source))
        {
            var target = GetUniqueDestinationPath(
                Path.Combine(destination, Path.GetFileName(dir)));
            CopyDirectory(dir, target);
        }
    }

    // ── Entry builders ────────────────────────────────────────────────────────

    private FileSystemEntry BuildDirectoryEntry(DirectoryInfo dir) =>
        new(dir.Name, ToRelative(dir.FullName), "directory", null, dir.LastWriteTimeUtc, null);

    private FileSystemEntry BuildFileEntry(FileInfo file) =>
        new(file.Name, ToRelative(file.FullName), "file",
            file.Length, file.LastWriteTimeUtc,
            file.Extension.TrimStart('.').ToLowerInvariant());

    // ── MIME types ────────────────────────────────────────────────────────────

    /// <summary>
    /// Maps common file extensions to MIME types so the browser can decide
    /// whether to display the file inline or trigger a download dialog.
    /// application/octet-stream is the safe fallback that always forces download.
    /// </summary>
    private static string GetContentType(string extension) => extension.ToLowerInvariant() switch
    {
        ".pdf"              => "application/pdf",
        ".jpg" or ".jpeg"   => "image/jpeg",
        ".png"              => "image/png",
        ".gif"              => "image/gif",
        ".svg"              => "image/svg+xml",
        ".webp"             => "image/webp",
        ".txt"              => "text/plain",
        ".html" or ".htm"   => "text/html",
        ".css"              => "text/css",
        ".js"               => "application/javascript",
        ".json"             => "application/json",
        ".xml"              => "application/xml",
        ".csv"              => "text/csv",
        ".md"               => "text/markdown",
        ".zip"              => "application/zip",
        ".tar"              => "application/x-tar",
        ".gz"               => "application/gzip",
        ".mp4"              => "video/mp4",
        ".mp3"              => "audio/mpeg",
        ".wav"              => "audio/wav",
        _                   => "application/octet-stream"
    };
}
