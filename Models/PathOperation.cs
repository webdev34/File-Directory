namespace FileDirectory.Models;

/// <summary>
/// Request body shared by the move and copy endpoints.
/// Both operations need exactly two paths, so one record covers both.
/// </summary>
/// <param name="SourcePath">Relative path of the file/directory to act on.</param>
/// <param name="DestinationPath">Relative path of the intended target location.</param>
public record PathOperation(string SourcePath, string DestinationPath);
