using FileDirectory.Services;

// Minimal bootstrap — no controller discovery overhead from scaffolded templates.
// We register only what we actually use.
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();

// FileSystemService is registered as a singleton because it holds no mutable
// per-request state — only the immutable home-directory path.
builder.Services.AddSingleton<FileSystemService>();

// Open CORS policy for development convenience.
// In production this should be locked down to a specific origin.
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader()));

var app = builder.Build();

app.UseCors();

// Serves index.html, app.js, styles.css from wwwroot/
app.UseStaticFiles();

app.MapControllers();

// SPA fallback: any request that doesn't match an API route or a static file
// gets index.html so that deep links (e.g. /?path=some/dir) work on refresh.
app.MapFallbackToFile("index.html");

app.Run();
