using FileDirectory.Models;
using FileDirectory.Services;
using Microsoft.AspNetCore.Mvc;

namespace FileDirectory.Controllers;

/// <summary>
/// REST API for browsing and managing the server-side file system.
///
/// All paths accepted by this controller are *relative* to the server's
/// configured HomeDirectory — the service layer enforces that invariant and
/// rejects anything that tries to escape the root.
///
/// Error handling pattern: the controller catches specific, known exceptions
/// and maps them to the appropriate HTTP status codes. Unexpected exceptions
/// are caught last and returned as 500 with a generic message so we never
/// leak internal stack traces to the client.
/// </summary>
[ApiController]
[Route("api/files")]
public class FilesController : ControllerBase
{
    private readonly FileSystemService _fs;
    private readonly ILogger<FilesController> _logger;

    public FilesController(FileSystemService fs, ILogger<FilesController> logger)
    {
        _fs = fs;
        _logger = logger;
    }

    // ── Browse ────────────────────────────────────────────────────────────────

    /// <summary>
    /// GET /api/files/browse?path=relative/path
    ///
    /// Returns the immediate children (files + subdirectories) of the given
    /// directory, along with aggregate statistics (counts and total size).
    /// Omitting <paramref name="path"/> returns the home directory root.
    /// </summary>
    [HttpGet("browse")]
    public IActionResult Browse([FromQuery] string? path)
    {
        try
        {
            var contents = _fs.GetDirectoryContents(path);
            return Ok(contents);
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (DirectoryNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error browsing path: {Path}", path);
            return StatusCode(500, new { error = "An unexpected error occurred." });
        }
    }

    // ── Search ────────────────────────────────────────────────────────────────

    /// <summary>
    /// GET /api/files/search?q=term&amp;path=optional/base
    ///
    /// Recursively searches for files and directories whose names contain
    /// <paramref name="q"/> (case-insensitive), starting at the given base path
    /// (defaults to root). Results are capped at 500 to keep responses fast.
    /// </summary>
    [HttpGet("search")]
    public IActionResult Search([FromQuery] string q, [FromQuery] string? path)
    {
        if (string.IsNullOrWhiteSpace(q))
            return BadRequest(new { error = "Query parameter 'q' is required." });

        try
        {
            var results = _fs.SearchFiles(q, path);
            return Ok(new { query = q, basePath = path ?? string.Empty, results });
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Search error — query: {Query}, path: {Path}", q, path);
            return StatusCode(500, new { error = "An unexpected error occurred." });
        }
    }

    // ── Download ──────────────────────────────────────────────────────────────

    /// <summary>
    /// GET /api/files/download?path=relative/file.txt
    ///
    /// Streams the file back to the client.
    /// The FileStreamResult returned by File() sets Content-Disposition:
    /// attachment so the browser triggers a save dialog rather than trying
    /// to navigate to the file.
    /// </summary>
    [HttpGet("download")]
    public IActionResult Download([FromQuery] string path)
    {
        if (string.IsNullOrWhiteSpace(path))
            return BadRequest(new { error = "Path is required." });

        try
        {
            var (stream, contentType, fileName) = _fs.GetFileForDownload(path);

            // File() wraps the stream in a FileStreamResult and disposes it after
            // the response is sent — we don't need a using block here.
            return File(stream, contentType, fileName);
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (FileNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Download error — path: {Path}", path);
            return StatusCode(500, new { error = "An unexpected error occurred." });
        }
    }

    // ── Upload ────────────────────────────────────────────────────────────────

    /// <summary>
    /// POST /api/files/upload?path=target/directory
    /// Body: multipart/form-data with one or more files in the "files" field.
    ///
    /// Multiple files can be uploaded in a single request. Each file is saved
    /// sequentially — for very large uploads a parallel approach would be faster,
    /// but sequential is simpler to reason about and sufficient for a PoC.
    /// </summary>
    [HttpPost("upload")]
    public async Task<IActionResult> Upload(
        [FromQuery] string? path,
        [FromForm] IFormFileCollection files)
    {
        if (files == null || files.Count == 0)
            return BadRequest(new { error = "No files were included in the request." });

        var saved = new List<string>();
        try
        {
            foreach (var file in files)
            {
                await _fs.SaveUploadedFileAsync(file, path ?? string.Empty);
                saved.Add(file.FileName);
            }
            return Ok(new { success = true, saved });
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Upload error — path: {Path}", path);
            return StatusCode(500, new { error = "An unexpected error occurred." });
        }
    }

    // ── Create Directory ──────────────────────────────────────────────────────

    /// <summary>
    /// POST /api/files/mkdir?path=parent/dir&amp;name=NewFolder
    ///
    /// Creates a new subdirectory named <paramref name="name"/> inside the
    /// directory at <paramref name="path"/>. Returns 409 Conflict if an item
    /// with that name already exists, so the client can show a clear message
    /// rather than a generic error.
    /// </summary>
    [HttpPost("mkdir")]
    public IActionResult CreateDirectory([FromQuery] string? path, [FromQuery] string name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { error = "Folder name is required." });

        try
        {
            _fs.CreateDirectory(path ?? string.Empty, name);
            return Ok(new { success = true });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            // 409 Conflict is the correct status when the resource already exists.
            return Conflict(new { error = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            // Return the OS message so we can see exactly which path was denied.
            return StatusCode(403, new { error = "Permission denied: " + ex.Message });
        }
        catch (IOException ex)
        {
            // Covers disk-full, read-only filesystem, and other I/O failures.
            return StatusCode(500, new { error = "I/O error: " + ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "mkdir error — path: {Path}, name: {Name}", path, name);
            return StatusCode(500, new { error = ex.Message });
        }
    }

    // ── Delete ────────────────────────────────────────────────────────────────

    /// <summary>
    /// DELETE /api/files?path=relative/path
    ///
    /// Deletes a file or recursively deletes a directory.
    /// This is irreversible — there is no trash/recycle bin.
    /// </summary>
    [HttpDelete]
    public IActionResult Delete([FromQuery] string path)
    {
        if (string.IsNullOrWhiteSpace(path))
            return BadRequest(new { error = "Path is required." });

        try
        {
            _fs.Delete(path);
            return Ok(new { success = true });
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (FileNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Delete error — path: {Path}", path);
            return StatusCode(500, new { error = "An unexpected error occurred." });
        }
    }

    // ── Move ──────────────────────────────────────────────────────────────────

    /// <summary>
    /// POST /api/files/move
    /// Body: { "sourcePath": "...", "destinationPath": "..." }
    ///
    /// Moves a file or directory. The operation fails if the destination
    /// already exists to prevent accidental overwrites.
    /// </summary>
    [HttpPost("move")]
    public IActionResult Move([FromBody] PathOperation request)
    {
        try
        {
            var actualPath = _fs.Move(request.SourcePath, request.DestinationPath);
            return Ok(new { success = true, destinationPath = actualPath });
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (FileNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Move error — {Src} → {Dst}",
                request.SourcePath, request.DestinationPath);
            return StatusCode(500, new { error = ex.Message });
        }
    }

    // ── Copy ──────────────────────────────────────────────────────────────────

    /// <summary>
    /// POST /api/files/copy
    /// Body: { "sourcePath": "...", "destinationPath": "..." }
    ///
    /// Copies a file or directory. Directory copies are performed recursively.
    /// The operation fails if the destination already exists.
    /// </summary>
    [HttpPost("copy")]
    public IActionResult Copy([FromBody] PathOperation request)
    {
        try
        {
            var actualPath = _fs.Copy(request.SourcePath, request.DestinationPath);
            return Ok(new { success = true, destinationPath = actualPath });
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (FileNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Copy error — {Src} → {Dst}",
                request.SourcePath, request.DestinationPath);
            return StatusCode(500, new { error = ex.Message });
        }
    }
}
