# ssstdout recipes

## Pipe Chrome console output to SSE

Chrome's `--enable-logging=stderr` flag surfaces `console.log` (and other
DevTools console messages) on stderr. Redirect that into ssstdout and you
can tail your page's logs from any browser tab or curl session.

Using `--user-data-dir` with a temporary directory forces a fresh Chrome
session, preventing Chrome from delegating to an already-running instance
(which would close the pipe immediately).

### Windows (PowerShell)

```powershell
& chrome "<url>" `
  "--enable-logging=stderr" `
  "--user-data-dir=$env:TEMP\chrome-$(Get-Random)" `
  2>&1 | Select-String ":CONSOLE:" | .\ssstdout.exe -k forever
```

### Linux / macOS

```bash
google-chrome "<url>" \
  --enable-logging=stderr \
  --user-data-dir="$(mktemp -d)" \
  2>&1 | grep --line-buffered ":CONSOLE:" | ssstdout -k forever
```

`-k forever` keeps the server alive after Chrome's main process exits,
since Chrome's multi-process architecture means the parent closes its
stderr before the renderers finish. The server stays up until all SSE
clients disconnect.
