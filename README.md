# FileDirectory

A web-based file manager built with **ASP.NET Core 8** (C#) and vanilla JavaScript. It lets you browse, search, upload, download, create folders, move, copy, and delete files on the server — all from a browser UI.

---

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Backend  | ASP.NET Core 8, C#                |
| Frontend | Vanilla HTML / CSS / JavaScript   |
| Hosting  | Kestrel (built-in ASP.NET server) |

---

## Project Structure

```
FileDirectory/
├── Controllers/
│   └── FilesController.cs     # REST API endpoints
├── Models/
│   ├── DirectoryContents.cs   # Browse response model
│   ├── DirectoryStats.cs      # File/folder count + size stats
│   └── PathOperation.cs       # Move/Copy request body model
├── Services/
│   └── FileSystemService.cs   # All file system logic
├── wwwroot/
│   ├── index.html             # Single-page app shell
│   ├── app.js                 # Frontend logic
│   └── styles.css             # UI styles
├── Program.cs                 # App startup & middleware
├── appsettings.json           # Configuration
└── FileDirectory.csproj       # Project file
```

---

## Configuration

Set the root directory the app is allowed to browse in `appsettings.json`:

```json
{
  "FileDirectory": {
    "HomeDirectory": "/path/to/your/root"
  }
}
```

If `HomeDirectory` is not set, it defaults to the current working directory at startup.

> **Security:** All client-supplied paths are validated against `HomeDirectory`. Any attempt to traverse outside the root (e.g. `../../etc/passwd`) is rejected with a `403 Forbidden`.

---

## API Endpoints

All routes are prefixed with `/api/files`. Paths are always **relative** to `HomeDirectory`.

| Method   | Route              | Description                                      |
|----------|--------------------|--------------------------------------------------|
| `GET`    | `/browse`          | List contents of a directory (`?path=`)          |
| `GET`    | `/search`          | Search files/folders by name (`?q=&path=`)       |
| `GET`    | `/download`        | Download a file (`?path=`)                       |
| `POST`   | `/upload`          | Upload one or more files (`?path=`, multipart)   |
| `POST`   | `/mkdir`           | Create a new folder (`?path=&name=`)             |
| `DELETE` | `/`                | Delete a file or folder (`?path=`)               |
| `POST`   | `/move`            | Move a file or folder (JSON body)                |
| `POST`   | `/copy`            | Copy a file or folder (JSON body)                |

### Move / Copy request body

```json
{
  "sourcePath": "folder/file.txt",
  "destinationPath": "other-folder/file.txt"
}
```

If the destination already exists, the name is automatically deduplicated (e.g. `file (1).txt`, `file (2).txt`).

---

## Features

- **Browse** — navigate directories with breadcrumb trail
- **Search** — recursive case-insensitive search, capped at 500 results; skips `node_modules`, `.git`, `bin`, `obj`, and other generated directories
- **Download** — stream any file to the browser with correct MIME type
- **Upload** — drag-and-drop or file picker, multiple files at once
- **Create folder** — with conflict detection (returns `409 Conflict` if name already exists)
- **Delete** — files and folders (recursive); irreversible, no trash bin
- **Move / Copy** — files and folders, with automatic name deduplication
- **Deep links** — URL hash reflects current path so the browser back button and page refresh work correctly

---

## Running the App

### Prerequisites

- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)

### Development

```bash
dotnet run
```

The app starts on `http://localhost:5000` (or the port shown in the terminal). Open that URL in your browser.

### Production build

```bash
dotnet publish -c Release -o ./publish
./publish/FileDirectory
```

---

## Notes

- CORS is open (`AllowAnyOrigin`) for development convenience. Lock it down before deploying publicly.
- Delete is permanent — there is no undo or recycle bin.
- Upload overwrites files with the same name silently; move/copy do not.
