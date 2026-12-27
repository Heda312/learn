# HTTP Anatomy, Status Codes & RESTful Endpoint Design

## 1. The Real-World Problem
A team builds an API with endpoints like `POST /doEverything`, returning `200 OK` even when a user is not found (`{ "ok": false, "msg": "err" }`). Frontend developers, monitoring dashboards, and API gateways cannot tell whether requests succeeded or failed because every alert sees 100% `200 OK`!

## 2. How It Works Under the Hood
**Simple Analogy (Sending a Postal Package):**
Every HTTP **Request** is a sealed package sent to a warehouse (server):
- **Method (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`)** = Instruction sticker on the box ("Read", "Create", "Replace", "Edit part", "Delete").
- **URL Path (`/tasks/42`)** = Exact shelf address (**Path Param** `42`).
- **Query String (`?status=done&limit=10`)** = Filter notes clipped to the box (**Query Params**).
- **Headers (`Authorization`, `Content-Type`)** = Metadata envelope (ID badge, language/format of contents).
- **Body (`{"title":"Buy milk"}`)** = The actual contents inside the box (only for `POST`/`PUT`/`PATCH`).

The server replies with an HTTP **Response**: **Status Code** (2xx success, 4xx client mistake, 5xx server bug) + **Headers** + **JSON Body**.

```mermaid
sequenceDiagram
    participant C as Client (Postman / Frontend)
    participant S as REST Server
    C->>S: POST /tasks (Content-Type: application/json, Body: {"title":"Study HTTP"})
    S-->>C: 201 Created (Location: /tasks/1, Body: {"id":"1","title":"Study HTTP"})
    C->>S: GET /tasks?status=todo&limit=10
    S-->>C: 200 OK (Body: {"items":[...],"total":1})
    C->>S: DELETE /tasks/999
    S-->>C: 404 Not Found (Body: {"error":"Task not found"})
```

```step-through
{
  "title": "RESTful Method & Status Code Mapping",
  "steps": [
    {
      "label": "1. Read Collection / Item (GET)",
      "state": "GET /notes?tag=work -> 200 OK (or 404 Not Found on /notes/:id)",
      "note": "GET must be safe and read-only; never create or delete records on GET."
    },
    {
      "label": "2. Create Resource (POST)",
      "state": "POST /notes -> 201 Created + Location header (or 400/422 on invalid body)",
      "note": "POST sends new resource data in the JSON body."
    },
    {
      "label": "3. Partial vs Full Update (PATCH vs PUT)",
      "state": "PATCH /notes/1 {title:'New'} -> 200 OK",
      "note": "PATCH updates only provided fields; PUT replaces the entire object."
    },
    {
      "label": "4. Remove Resource (DELETE)",
      "state": "DELETE /notes/1 -> 204 No Content (or 404 if missing)",
      "note": "204 has an empty response body—do not send JSON with 204."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **REST is ideal** for CRUD resources, public APIs, and standard web/mobile backends because HTTP caching, status codes, and tools (Postman/Insomnia/Bruno) work out of the box.
- **Keep URLs noun-based**, but for non-CRUD commands (e.g., `POST /auth/logout` or `POST /orders/:id/cancel`), a clean action sub-resource is clearer than forcing awkward nouns.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Returning `200 OK` on errors**
Monitoring tools track 4xx/5xx rates; returning 200 masks outages and breaks `res.ok` checks in `fetch()`.

**Anti-Pattern 2: Mutating state via `GET /tasks/delete?id=5`**
Web crawlers, browser prefetchers, and retries freely call `GET` links—suddenly deleting user data!

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why a REST API should use plural nouns with HTTP verbs (POST /tasks) and proper status codes (201, 404, 422) instead of returning 200 OK for every error.
