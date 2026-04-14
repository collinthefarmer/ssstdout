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

## Watch a long-running build

```bash
make all 2>&1 | ssstdout -p 3000
```

Share `http://<your-ip>:3000` with teammates so they can watch the build
from their own machines without SSH access.

## Tail a log file on a fixed port

```bash
tail -f /var/log/app/output.log | ssstdout -p 9090
```

Point a dashboard, monitoring tool, or browser at `http://localhost:9090`
for a live feed.

## Stream Docker container logs

```bash
docker logs -f <container> 2>&1 | ssstdout -p 4000
```

Useful when you want to share container output with someone who doesn't
have Docker access.

## Monitor a test suite

```bash
bun test --watch 2>&1 | ssstdout -p 5000
```

Keep a browser tab open on `localhost:5000` while you edit code — test
results appear as they run.

## Filter and forward journald logs

```bash
journalctl -fu my-service --no-pager | grep --line-buffered "ERROR" | ssstdout -p 7000
```

Only ERROR lines make it through. Combine with `--no-history` if you only
care about new errors:

```bash
journalctl -fu my-service --no-pager \
  | grep --line-buffered "ERROR" \
  | ssstdout -p 7000 --no-history
```

## Pipe SSH remote output locally

```bash
ssh server 'tail -f /var/log/app.log' | ssstdout -p 8080
```

The SSH session's stdout becomes the SSE stream. Anyone on your local
network can open the browser and watch the remote log.
