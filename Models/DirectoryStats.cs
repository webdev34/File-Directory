namespace FileDirectory.Models;

/// <summary>
/// Aggregate counts and size for the current directory view.
/// TotalSize is the sum of direct-child file sizes only — no recursive walk —
/// so it is always fast regardless of how deep the tree is.
/// </summary>
/// <param name="TotalFiles">Number of files directly inside this directory.</param>
/// <param name="TotalFolders">Number of subdirectories directly inside this directory.</param>
/// <param name="TotalSize">Sum of all direct child file sizes in bytes.</param>
public record DirectoryStats(int TotalFiles, int TotalFolders, long TotalSize);
