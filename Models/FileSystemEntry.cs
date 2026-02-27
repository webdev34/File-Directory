namespace FileDirectory.Models;

/// <summary>
/// Represents a single file or directory returned by the browse/search endpoints.
/// Using a positional record gives us value equality and a compact constructor for free.
/// </summary>
/// <param name="Name">Display name (filename or folder name).</param>
/// <param name="RelativePath">Path relative to the configured home directory, using forward slashes.</param>
/// <param name="Type">"file" or "directory" — kept as a string so it serialises cleanly to JSON.</param>
/// <param name="Size">Byte count for files; null for directories (calculating recursive dir size is expensive).</param>
/// <param name="Modified">Last-write time in UTC, so clients can display it in their own locale.</param>
/// <param name="Extension">Lowercase extension without the dot, e.g. "pdf". Null for directories.</param>
public record FileSystemEntry(
    string Name,
    string RelativePath,
    string Type,
    long? Size,
    DateTime Modified,
    string? Extension);
