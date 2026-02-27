namespace FileDirectory.Models;

/// <summary>
/// Full response payload for the browse endpoint.
/// Bundles the requested path, its entries, and summary statistics
/// so the client only needs a single request to render the directory view.
/// </summary>
/// <param name="Path">The relative path that was browsed (empty string = root).</param>
/// <param name="Entries">Files and subdirectories inside this directory.</param>
/// <param name="Stats">Aggregate counts and size for the view.</param>
public record DirectoryContents(
    string Path,
    IEnumerable<FileSystemEntry> Entries,
    DirectoryStats Stats);
