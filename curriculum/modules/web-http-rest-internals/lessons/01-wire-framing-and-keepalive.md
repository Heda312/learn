# TCP Byte Streams, HTTP/1.1 Framing & Keep-Alive Pipelines

## 1. The Real-World Problem
An internal checkout service passed every unit test and local `curl` smoke check, yet failed intermittently in production whenever mobile clients sent payloads larger than 16 KB or reused a keep-alive connection through an edge proxy. Logs were filled with `SyntaxError: Unexpected end of JSON input` and clients hung waiting for responses that never arrived. The root cause was treating each TCP `data` event as a complete HTTP request and discarding trailing bytes after parsing the first message.

## 2. How It Works Under the Hood
TCP provides an **ordered byte stream** with zero concept of HTTP message boundaries. The kernel and intermediate routers may fragment a single HTTP request across five TCP packets or coalesce two keep-alive HTTP requests into one `data` buffer.

HTTP/1.1 reconstructs message boundaries deterministically from two framing signals:
1. **Header terminator:** `\r\n\r\n` (CRLFCRLF) marks the exact byte boundary between the header section and the body.
2. **Body length:** `Content-Length` specifies the exact number of **raw UTF-8 octets (bytes)** in the body, or `Transfer-Encoding: chunked` frames length-prefixed chunks.

```mermaid
sequenceDiagram
    participant C as Client Socket
    participant B as Per-Socket Buffer
    participant R as Router Dispatch
    C->>B: Chunk 1: "POST /orders HTTP/1.1\r\nContent-Len"
    Note over B: No \r\n\r\n yet — enforce MAX_HEADER_BYTES and wait
    C->>B: Chunk 2: "gth: 12\r\n\r\n{\"a\":1,\"b\":"
    Note over B: Headers parsed; 11 of 12 body bytes arrived
    C->>B: Chunk 3: "}GET /health HTTP/1.1\r\n\r\n"
    B->>R: Dispatch Request 1 (exact 12 body bytes)
    Note over B: Slice consumed bytes; retain "GET /health..."
    B->>R: Dispatch Request 2 from retained buffer
```

```step-through
{
  "title": "Keep-Alive Framing Across Fragmented & Coalesced TCP Chunks",
  "steps": [
    {
      "label": "1. Fragmented Header Chunk",
      "state": "buf = 'POST /orders HTTP/1.1\\r\\nContent-Len' (34 bytes), headerEnd = -1",
      "note": "No CRLFCRLF delimiter yet. Check buf.length <= MAX_HEADER_BYTES (8192) to stop Slowloris memory floods, then wait for the next chunk."
    },
    {
      "label": "2. Header Complete, Body Partial",
      "state": "headerEnd = 46, contentLength = 12, bodyBytesAvailable = 11",
      "note": "Header names are normalized to lowercase and split on the first ':' only. Because 11 < 12, do not call JSON.parse yet."
    },
    {
      "label": "3. Coalesced Tail + Second Request",
      "state": "buf contains remaining 1 byte ('}') + 25 bytes of 'GET /health HTTP/1.1\\r\\n\\r\\n'",
      "note": "Consume exactly headerEnd + 4 + 12 bytes for Request 1, then set buf = buf.subarray(consumed) and loop immediately to parse Request 2."
    },
    {
      "label": "4. Exact UTF-8 Response Framing",
      "state": "body = '{\"city\":\"Zürich\"}', body.length = 17, Buffer.byteLength(body, 'utf8') = 18",
      "note": "Write Content-Length: 18 (bytes, not UTF-16 code units) so the client knows the exact byte boundary on the persistent connection."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Buffered in-memory request parsing** is ideal for JSON REST APIs with strict body caps (e.g., 64 KB–1 MB), because it keeps validation and signature checks simple.
- **Do NOT buffer entire bodies in RAM** for large binary file uploads or video streaming; stream incoming chunks directly to object storage or disk with backpressure instead.
- **Keep-alive reuse** avoids repeated TCP/TLS handshake latency (~1–3 RTTs), but idle connections consume file descriptors and memory—always pair keep-alive with idle socket timeouts and bounded header/body caps.

## 4. Production Anti-Patterns
1. **Using JavaScript `string.length` for `Content-Length`:**
   ```js
   // Bad: multi-byte UTF-8 characters undercount bytes and corrupt keep-alive streams
   const headers = `Content-Length: ${body.length}\r\n\r\n`;

   // Good: always measure raw UTF-8 octets
   const headers = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n`;
   ```
2. **Splitting header lines with `line.split(":")`:**
   ```js
   // Bad: loses ':3000' from 'Host: api.internal:3000' and breaks Date timestamps
   const [key, val] = line.split(":");

   // Good: split strictly on the first colon and normalize header keys
   const sep = line.indexOf(":");
   const key = line.slice(0, sep).trim().toLowerCase();
   const val = line.slice(sep + 1).trim();
   ```
3. **Resetting the socket buffer with `buf = Buffer.alloc(0)` after one request:**
   ```js
   // Bad: drops coalesced bytes of the next keep-alive request
   buf = Buffer.alloc(0);

   // Good: slice only consumed bytes and continue looping while complete frames remain
   buf = buf.subarray(headerEnd + 4 + contentLength);
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why reading from a TCP socket in a single 'data' event cannot be treated as one HTTP request, and how a keep-alive server knows exactly where one request ends and the next begins.
