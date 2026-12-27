# Asynchronous JavaScript, Event Loop & Node.js Ecosystem

## 1. The Real-World Problem
A Node.js API handles 500 requests per second smoothly—until someone adds a feature that reads a 20 MB JSON catalog using `fs.readFileSync()` inside a route handler. Instantly, every other user's `/health` and `/login` requests stall for 400 ms, even though they never touch that file.

## 2. How It Works Under the Hood
**Simple Analogy (One Barista, Many Espresso Machines):**
Imagine a coffee shop with **one single barista** (Node's single JS main thread) and **many automatic machines** (OS network sockets, disk I/O via libuv).
- **Blocking (Sync):** The barista presses start on the espresso machine and stares at it motionless for 30 seconds while 20 customers wait in line.
- **Non-Blocking (Async/Event Loop):** The barista starts the machine, hands the customer a buzzer (a **Promise**), and immediately serves the next customer. When the machine beeps, the Event Loop puts the finished order back in line so the barista hands it over.

**Bridge from Python:**
- JS `async/await` works almost identically to Python's `asyncio`, except **the Event Loop is always running automatically in Node.js**—you never call `asyncio.run()`.
- `package.json` is Node's equivalent of `pyproject.toml` + `requirements.txt`, and `npm`/`pnpm` is like `pip`/`uv`. Setting `"type": "module"` enables standard `import`/`export` (ES Modules).

```mermaid
sequenceDiagram
    participant CS as Call Stack (1 Barista)
    participant IO as OS / libuv (Async I/O)
    participant MQ as Microtask Queue (Promises)
    participant TQ as Task Queue (Timers / I/O)
    CS->>IO: fetch(url) / fs.readFile()
    Note over CS: Immediately handles next request!
    IO-->>TQ: Response bytes ready
    IO-->>MQ: Promise resolved (.then / await resume)
    MQ->>CS: Event Loop drains ALL microtasks first
    TQ->>CS: Then runs next macrotask callback
```

```step-through
{
  "title": "Event Loop Execution Order (Sync vs Microtask vs Macrotask)",
  "steps": [
    {
      "label": "1. Synchronous Call Stack Runs First",
      "state": "console.log('start') -> prints 'start'",
      "note": "All synchronous lines in the current turn finish before the Event Loop checks any queue."
    },
    {
      "label": "2. Async Work Registered",
      "state": "setTimeout(cb, 0) -> Timer Queue; Promise.resolve().then(fn) -> Microtask Queue",
      "note": "Neither callback runs immediately; they wait in their respective queues."
    },
    {
      "label": "3. Microtask Queue Drains Completely",
      "state": "fn() runs -> prints 'promise'",
      "note": "Promises and awaited continuations always run BEFORE setTimeout/setImmediate callbacks."
    },
    {
      "label": "4. Macrotask Queue Runs Next",
      "state": "cb() runs -> prints 'timeout'",
      "note": "Once microtasks are empty, the Event Loop picks the next timer or I/O callback."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Node.js shines at I/O-bound workloads** (REST APIs, proxies, database calls, CLI fetchers) where the server spends 95% of its time waiting on networks or disks.
- **Do NOT run heavy CPU-bound math** (video transcoding, huge ML training, synchronous bcrypt loops) on the main thread; offload CPU work to Worker Threads or a dedicated service.
- **Use `fs/promises` everywhere after startup.** Sync `fs.*Sync` is acceptable ONLY once at CLI/server boot before listening for traffic.

## 4. Production Anti-Patterns
**Anti-Pattern 1: `forEach(async ...)` silently drops awaits**
```javascript
// BAD: saveItem promises are never awaited!
items.forEach(async (item) => {
  await saveItem(item);
});

// GOOD: sequential with for...of, or parallel with Promise.allSettled
for (const item of items) {
  await saveItem(item);
}
```

**Anti-Pattern 2: Ignoring `res.ok` on `fetch()`**
```javascript
// BAD: 500 HTML error page causes confusing JSON SyntaxError
const data = await (await fetch(url)).json();

// GOOD: check HTTP status and attach a timeout
const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const data = await res.json();
```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why calling fs.readFileSync or a heavy CPU loop inside a Node.js server stalls every other user, and how the Event Loop keeps async/await I/O non-blocking.
