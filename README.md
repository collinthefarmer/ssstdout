# ssstdout

Pipe any command's output to Server-Sent Events. Open the URL in a browser
and watch it scroll, or point `curl` at `/events` and consume the stream
programmatically. Late-joining clients get the full history by default.

## Install

Grab a prebuilt binary from Releases, or build from source:

```bash
bun install
bun build          # linux
bun build-windows  # windows
bun build-mac      # macOS (Apple Silicon)
```

## Usage

```
some-command | ssstdout [options]
```

### Options

| Flag | Description |
|------|-------------|
| `-p, --port <port>` | Port to listen on (default: OS-assigned) |
| `-k, --keep-alive <sec>` | Keep server alive after stdin closes. Use `forever` to stay up until all clients disconnect |
| `--no-history` | Don't replay buffered output to late-joining clients |
| `-h, --help` | Show help |

### Examples

```bash
# tail a log file to the browser
tail -f /var/log/syslog | ssstdout -p 8080

# watch a build
npm run build 2>&1 | ssstdout

# consume the raw SSE stream
curl -N http://localhost:8080/events
```

### Endpoints

| Path | Description |
|------|-------------|
| `/` | Built-in dark-themed terminal viewer |
| `/events` | Raw SSE stream (`event: output`, `event: close`) |

## How it works

ssstdout reads stdin line by line and broadcasts each line as a numbered SSE
event to every connected client. When stdin closes, connected clients receive
a `close` event and the server shuts down — unless `--keep-alive` tells it
to wait.

Each event carries an incrementing `id`, so clients that reconnect
automatically resume where they left off (standard `EventSource` behavior).

See [RECIPES.md](RECIPES.md) for more involved examples.

## License

[GPL-3.0](LICENSE)
