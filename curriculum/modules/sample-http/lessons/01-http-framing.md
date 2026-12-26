# HTTP/1.1 Framing Over TCP Byte Streams

## 1. The Real-World Problem
A Node.js API service behind a reverse proxy intermittently returned `400 Bad Request` or truncated JSON payloads under high concurrency, even though local tests using small `curl` payloads always passed. The root cause was a custom proxy parser that treated each TCP `data` event as one complete HTTP request.

## 2. How It Works Under the Hood
TCP provides an ordered **byte stream**, not message boundaries. Packets can be fragmented across multiple reads or coalesced into a single read (pipelining/keep-alive). HTTP/1.1 defines explicit framing rules:
- Headers terminate at the first `\r\n\r\n` sequence.
- Request body boundaries come from `Content-Length` (exact byte count) or `Transfer-Encoding: chunked`.

```mermaid
sequenceDiagram
    participant C as Client Socket
    participant S as Server Buffer
    C->>S: Chunk 1: "POST /echo HTTP/1.1\r\nContent-Len"
    Note over S: No \r\n\r\n yet — keep buffering
    C->>S: Chunk 2: "gth: 5\r\n\r\nhe"
    Note over S: Headers complete; need 3 more body bytes
    C->>S: Chunk 3: "llo"
    Note over S: 5/5 body bytes arrived — dispatch request
```

```step-through
{
  "title": "Framing a Fragmented HTTP/1.1 POST Request",
  "steps": [
    {
      "label": "1. Partial Headers Arrive",
      "state": "buffer = 'POST /echo HTTP/1.1\\r\\nContent-Len'",
      "note": "No \\r\\n\\r\\n delimiter exists yet, so the parser waits for more bytes."
    },
    {
      "label": "2. Header Terminator + Partial Body",
      "state": "headersDone = true, contentLength = 5, bodyBytes = 2 ('he')",
      "note": "Header block is parsed, but body has only 2 of 5 expected bytes."
    },
    {
      "label": "3. Remaining Body Bytes Arrive",
      "state": "bodyBytes = 5 ('hello'), remainingInBuffer = 0",
      "note": "Full request is ready; any trailing bytes stay in the buffer for the next keep-alive request."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Buffered full-request parsing** is simple for small JSON payloads, but unbounded buffering invites memory exhaustion (Slowloris / header-flood attacks). Always enforce max header and body size caps.
- For multi-megabyte uploads, stream body chunks incrementally instead of concatenating the entire payload into RAM.

## 4. Production Anti-Patterns
1. **Using `string.length` instead of `Buffer.byteLength`:**
   ```js
   // Bad: multi-byte UTF-8 characters undercount bytes and truncate the body
   const headers = `Content-Length: ${body.length}\r\n\r\n`;

   // Good: always measure raw UTF-8 byte length
   const headers = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n`;
   ```
2. **Discarding extra bytes after a request on a keep-alive connection:**
   Always slice out only the consumed bytes (`headerEnd + 4 + contentLength`) and keep any remaining buffer bytes for the next request.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why an HTTP server reading from a TCP socket cannot assume a single data chunk contains one complete HTTP request.
