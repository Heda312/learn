# REST Semantics, Boundary Validation, Idempotency & Timeout Budgets

## 1. The Real-World Problem
During a brief latency spike on a downstream payment processor, an e-commerce checkout API let outbound HTTP calls wait indefinitely without a timeout. Workers piled up, clients timed out after 30 seconds and retried `POST /orders`, and customers were double-charged because the API neither enforced an `Idempotency-Key` nor returned structured `4xx` vs `5xx` error codes. Worse, unhandled validation failures returned `200 OK` or crashed Node with `ERR_HTTP_HEADERS_SENT`.

## 2. How It Works Under the Hood
A production REST handler is a **layered boundary contract**, not a thin wrapper around a database:

1. **Transport & Framing Guards:** Enforce `Content-Type: application/json` (`415 Unsupported Media Type`), max body byte limits (`413 Content Too Large`), and valid JSON syntax (`400 Bad Request`).
2. **Domain Boundary Validation:** Validate types, ranges, allowed enum states, and reject prototype-polluting keys (`__proto__`, `constructor`) before touching business logic (`422 Unprocessable Entity` with field-level error details).
3. **Method & State Semantics:** Return `405 Method Not Allowed` with an `Allow` header when a path exists for other methods; return `201 Created` + `Location` for new resources; return `204 No Content` with zero response body bytes; return `409 Conflict` for illegal state transitions or mismatched idempotency payloads.
4. **Idempotency Store:** For non-idempotent mutations (`POST`), store `(idempotencyKey -> payloadHash, statusCode, responseBody)`. Identical retries replay the stored response without re-executing side effects; reusing the same key with a different payload hash fails fast with `409 Conflict`.
5. **Explicit Upstream Timeout Budgets:** Every outbound `fetch()` uses `AbortSignal.timeout(timeoutMs)`. An aborted/timed-out upstream maps to `504 Gateway Timeout`; an upstream `5xx` or corrupt payload maps to `502 Bad Gateway` with sanitized error messages.

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> CT{"Content-Type JSON?"}
    CT -- No --> E415["415 Unsupported Media Type"]
    CT -- Yes --> Parse{"Valid JSON & <= Limit?"}
    Parse -- Too Large --> E413["413 Content Too Large"]
    Parse -- Syntax Error --> E400["400 Bad Request"]
    Parse -- Valid --> Schema{"Domain Schema Valid?"}
    Schema -- Invalid --> E422["422 Unprocessable Entity"]
    Schema -- Valid --> Idem{"Idempotency-Key Seen?"}
    Idem -- Same Hash --> Replay["Replay Stored 201 Response"]
    Idem -- Different Hash --> E409["409 Conflict"]
    Idem -- New Key --> Upstream["Upstream fetch with AbortSignal.timeout"]
    Upstream -- Timeout --> E504["504 Gateway Timeout"]
    Upstream -- 5xx / Bad Body --> E502["502 Bad Gateway"]
    Upstream -- OK --> OK201["201 Created + Location"]
```

```step-through
{
  "title": "Handling a Retried POST /orders After a Mid-Flight Network Drop",
  "steps": [
    {
      "label": "1. First Request Executes",
      "state": "Idempotency-Key: ord-882, payloadHash: sha256(body), status: executing",
      "note": "Request passes 415/413/400/422 guards, reserves inventory within timeoutMs, creates order #101, and caches { payloadHash, status: 201, body }."
    },
    {
      "label": "2. Response Lost on Wire",
      "state": "Server committed order #101; Client socket reset before receiving 201",
      "note": "The client cannot tell whether the server processed the order or dropped it before execution, so its retry policy resends the exact request."
    },
    {
      "label": "3. Identical Retry Hits Cache",
      "state": "Key 'ord-882' found, incomingHash === cached.payloadHash",
      "note": "Server skips creating a duplicate order and replays the exact cached 201 response with Location: /orders/101."
    },
    {
      "label": "4. Conflicting Reuse Rejected",
      "state": "Key 'ord-882' sent again with qty=99 (incomingHash !== cached.payloadHash)",
      "note": "Server refuses to silently return stale data or overwrite the order; it returns 409 Conflict immediately."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Idempotency keys** add a small storage and TTL-cleanup cost (e.g., 24 hours in SQLite/database) and require hashing canonical payloads; skip them for naturally idempotent reads (`GET`) or unconditional full replacements (`PUT`), where HTTP semantics already permit safe retries.
- **Tight upstream timeout budgets** (e.g., 1–3 seconds) protect your event loop and connection pool from cascading failure, but setting them shorter than the upstream's p99 latency creates false `504` storms and retry amplification.

## 4. Production Anti-Patterns
1. **Missing `return` after writing an error response (`ERR_HTTP_HEADERS_SENT` crash):**
   ```js
   // Bad: execution falls through and attempts a second writeHead(201)
   if (!authorized) {
     res.writeHead(401, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: "Unauthorized" }));
   }
   res.writeHead(201); // Crashes with ERR_HTTP_HEADERS_SENT!

   // Good: always return immediately when terminating a response
   if (!authorized) {
     res.writeHead(401, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: "Unauthorized" }));
     return;
   }
   ```
2. **Leaking raw upstream or database stack traces to callers:**
   ```js
   // Bad: exposes internal hostnames, file paths, and SQL details
   catch (err) {
     res.writeHead(500).end(JSON.stringify({ error: err.stack }));
   }

   // Good: distinguish timeout (504) vs upstream failure (502) and log details server-side
   catch (err) {
     const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
     res.writeHead(isTimeout ? 504 : 502, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: isTimeout ? "Upstream timeout" : "Upstream unavailable" }));
   }
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why retrying a timed-out HTTP POST without an idempotency key can corrupt production state even when the client saw a network error, and how boundary validation differs from database errors.
