import { parseArgs } from "util";

// --- Args ---

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    port: { type: "string", short: "p", default: "0" },
    "no-history": { type: "boolean", default: false },
    "keep-alive": { type: "string", short: "k", default: "0" },
    help: { type: "boolean", short: "h", default: false },
  },
  strict: true,
  allowPositionals: false,
});

if (values.help) {
  console.error(`ssstdout — pipe stdout to Server-Sent Events

Usage:
  some-command | ssstdout [options]

Options:
  -p, --port <port>       Port to listen on (default: OS-assigned)
  -k, --keep-alive <sec>  Keep server alive after stdin closes (default: 0)
                           Use "forever" to stay up until all clients leave
  --no-history             Don't replay buffered output to late-joining clients
  -h, --help               Show this help

Examples:
  my-server 2>&1 | ssstdout
  tail -f /var/log/syslog | ssstdout -p 8080`);
  process.exit(0);
}

if (process.stdin.isTTY) {
  console.error("ssstdout: nothing piped to stdin");
  console.error("Usage: some-command | ssstdout [options]");
  console.error("Try --help for more info.");
  process.exit(1);
}

const port = parseInt(values.port!, 10);
const replayHistory = !values["no-history"];
const keepAliveRaw = values["keep-alive"]!;
const keepAliveForever = keepAliveRaw === "forever";
const keepAliveSec = keepAliveForever ? Infinity : parseInt(keepAliveRaw, 10);

// --- State ---

const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Client = ReadableStreamDefaultController<Uint8Array>;
const clients = new Set<Client>();
const history: string[] = [];
let nextId = 1;

// --- SSE helpers ---

function formatEvent(id: number, data: string): string {
  return `id: ${id}\nevent: output\ndata: ${data}\n\n`;
}

function broadcast(line: string) {
  const frame = formatEvent(nextId++, line);
  history.push(frame);
  const encoded = encoder.encode(frame);
  for (const client of clients) {
    try {
      client.enqueue(encoded);
    } catch {
      clients.delete(client);
    }
  }
}

let stdinEnded = false;

function shutdown() {
  const closeFrame = "event: close\ndata: stream ended\n\n";
  const encoded = encoder.encode(closeFrame);
  for (const client of clients) {
    try {
      client.enqueue(encoded);
      client.close();
    } catch {}
  }
  clients.clear();

  setTimeout(() => {
    server.stop();
    process.exit(0);
  }, 2000);
}

function maybeShutdown() {
  if (stdinEnded && clients.size === 0) {
    shutdown();
  }
}

function scheduleShutdownAfterStdin() {
  stdinEnded = true;

  if (keepAliveForever) {
    // stay alive until all clients disconnect — maybeShutdown handles it
    console.error("ssstdout: stdin closed, keeping server alive until clients disconnect");
    if (clients.size === 0) shutdown();
    return;
  }

  if (keepAliveSec > 0) {
    console.error(`ssstdout: stdin closed, keeping server alive for ${keepAliveSec}s`);
    setTimeout(shutdown, keepAliveSec * 1000);
  } else {
    shutdown();
  }
}

// --- HTML UI ---

const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>ssstdout</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #1a1a1a; color: #e0e0e0; font-family: monospace; padding: 1rem; }
  #output { white-space: pre-wrap; word-wrap: break-word; font-size: 14px; line-height: 1.4; }
  #status { color: #888; margin-bottom: 0.5rem; font-size: 12px; }
  .ended { color: #f59e0b; }
</style>
</head>
<body>
<div id="status">connected</div>
<div id="output"></div>
<script>
const output = document.getElementById("output");
const status = document.getElementById("status");
const es = new EventSource("/events");

es.addEventListener("output", (e) => {
  output.textContent += e.data + "\\n";
  window.scrollTo(0, document.body.scrollHeight);
});

es.addEventListener("close", (e) => {
  status.textContent = "stream ended";
  status.className = "ended";
  es.close();
});

es.onerror = () => {
  status.textContent = "disconnected";
  status.className = "ended";
};
</script>
</body>
</html>`;

// --- HTTP Server ---

const server = Bun.serve({
  port,
  fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/") {
      return new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/events") {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          if (replayHistory) {
            for (const frame of history) {
              controller.enqueue(encoder.encode(frame));
            }
          }
          clients.add(controller);
        },
        cancel(controller) {
          clients.delete(controller as Client);
          if (stdinEnded && keepAliveForever) maybeShutdown();
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.error(`ssstdout listening on http://localhost:${server.port}`);

// --- Stdin reading ---

(async () => {
  const reader = Bun.stdin.stream().getReader();
  let leftover = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    leftover += decoder.decode(value, { stream: true });
    const lines = leftover.split("\n");
    leftover = lines.pop()!;

    for (const line of lines) {
      broadcast(line);
    }
  }

  if (leftover.length > 0) {
    broadcast(leftover);
  }

  scheduleShutdownAfterStdin();
})();
