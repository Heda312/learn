# Type System Fundamentals, Interfaces, Unions & Avoiding any

## 1. The Real-World Problem
In plain JavaScript, renaming `user.fullName` to `user.name` in one file leaves 12 other files silently reading `undefined`. You only discover the bug when a paying customer hits `POST /checkout` at 2 AM and crashes with `Cannot read properties of undefined (reading 'trim')`.

## 2. How It Works Under the Hood
**Simple Analogy (Official Form Template vs. Blank Scrap Paper):**
Plain JavaScript is like accepting any scribbled note on scrap paper—you only find out the phone number is missing when you try to dial it. **TypeScript** is like giving every department a printed form template (`interface` / `type`) checked by a strict clerk (`tsc`) *before* the code ever runs.

**Bridge from Python & OOP:**
- If you used Python's `typing`, `dataclass`, or `Protocol`, TypeScript feels immediately familiar—except TypeScript's checker is **structural** (duck typing at compile time: if an object has the right shape, it matches the interface!).
- `string`, `number`, `boolean` -> primitives.
- `string[]` -> Python `list[str]`.
- `[string, number]` -> Tuple (fixed length & position types).
- `type Status = "todo" | "in_progress" | "done"` -> Literal Union (often cleaner and lighter than `enum` in JS/TS).
- `unknown` vs `any`: `any` turns off the security camera completely. `unknown` says "I don't know what this is yet—force me to inspect it first!"

```mermaid
flowchart TD
    A["External JSON Input
(type: unknown)"] --> B{"Runtime Check:
typeof & fields valid?"}
    B -- No --> C["Return Structured Error
(400 / 422)"]
    B -- Yes --> D["Narrowed to Interface User
(Safe autocomplete & compile checks)"]
```

```step-through
{
  "title": "Compile-Time Check vs. Runtime Erasure",
  "steps": [
    {
      "label": "1. Authoring (.ts)",
      "state": "interface Task { id: string; title: string; due?: string }",
      "note": "Optional `?` forces you to check `task.due` before calling string methods on it."
    },
    {
      "label": "2. Union & Intersection Composition",
      "state": "type Role = 'admin' | 'user'; type AuthUser = User & { role: Role }",
      "note": "Union (`|`) restricts allowed values; Intersection (`&`) merges two shapes into one."
    },
    {
      "label": "3. Type Checking (tsc --noEmit)",
      "state": "Catches typos, wrong argument types, and missing null checks before deployment.",
      "note": "Zero runtime overhead—all checks happen during development/CI."
    },
    {
      "label": "4. Runtime Execution (tsx / Node.js)",
      "state": "Types are stripped to pure JavaScript.",
      "note": "Because types vanish at runtime, external inputs (HTTP/JSON/.env) still require runtime validation!"
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use Literal Unions (`'admin' | 'user'`)** over `enum` in most backend DTOs—they serialize cleanly to JSON and emit zero extra runtime JavaScript code.
- **Avoid `as SomeType` assertions** on untrusted API responses; they lie to the compiler without checking the actual bytes.
- **Avoid `any`**, even "temporarily"—one `any` infects every function that touches it.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Silencing errors with `any`**
```typescript
// BAD: compiles fine, crashes at runtime if body.title is missing
function formatTitle(body: any) {
  return body.title.toUpperCase();
}

// GOOD: accept unknown and narrow safely
function formatTitle(body: unknown): string {
  if (typeof body !== "object" || body === null || typeof (body as Record<string, unknown>).title !== "string") {
    throw new Error("Invalid title");
  }
  return (body as { title: string }).title.toUpperCase();
}
```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why using 'unknown' instead of 'any' for incoming JSON payloads prevents runtime crashes in backend APIs, and when to prefer union types over booleans.
