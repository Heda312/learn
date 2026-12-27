# Generics, Utility Types, Type Narrowing & Strict tsconfig.json

## 1. The Real-World Problem
Without Generics, a backend codebase quickly duplicates `UserApiResponse`, `TaskApiResponse`, `OrderApiResponse`, plus `CreateTaskInput`, `UpdateTaskInput`, and `PublicTaskDto`. When one field changes, half the duplicated interfaces drift out of sync.

## 2. How It Works Under the Hood
**Simple Analogy (Standard Shipping Container `<T>`):**
A **Generic** (`ApiResponse<T>`, `Repository<T>`) is like a standard shipping container: the container has the exact same lock, dimensions, and crane hooks (`status`, `data`, `timestamp`), while `<T>` is simply the label saying what cargo is inside (`User`, `Task`, or `Product`).

**Utility Types (Built-in Type Transformers):**
- `Partial<Task>` -> all fields optional (great for `PATCH /tasks/:id`).
- `Pick<User, 'id' | 'name'>` -> keep only listed keys.
- `Omit<User, 'passwordHash'>` -> remove sensitive keys for API responses.
- `Record<string, number>` -> typed key-value dictionary (like Python `dict[str, int]`).

**Strict `tsconfig.json` & Running TS:**
Always set `"strict": true` (and `"noUncheckedIndexedAccess": true` for safer array/record lookups). In modern Node.js backend development, run TypeScript directly with **`tsx`** (`npx tsx src/index.ts`) during development and check types with `tsc --noEmit`.

```mermaid
flowchart LR
    U["interface User
{ id, email, passwordHash, role }"] --> P["Omit<User, 'passwordHash'>
PublicUser DTO"]
    U --> U2["Partial<Omit<User, 'id'>>
UpdateUserInput"]
    P --> G["ApiResponse<PublicUser>
{ ok: true, data: PublicUser }"]
```

```step-through
{
  "title": "Type Narrowing on a Discriminated Union",
  "steps": [
    {
      "label": "1. Define Result<T, E>",
      "state": "type Result<T, E> = { ok: true; data: T } | { ok: false; error: E }",
      "note": "The shared literal field `ok` acts as the discriminant."
    },
    {
      "label": "2. Branch on Discriminant",
      "state": "if (!res.ok) { return console.error(res.error); }",
      "note": "Inside this `if`, TypeScript knows `res` MUST have `.error` and NOT `.data`."
    },
    {
      "label": "3. Safe Fallthrough",
      "state": "return res.data;",
      "note": "After the early return, TypeScript automatically narrows `res` to `{ ok: true; data: T }`."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use Generics** when 2+ functions/classes share identical logic over different data types (repositories, pagination wrappers, HTTP fetchers).
- **Do NOT over-engineer nested conditional types** that teammates cannot read—prefer clear interfaces and standard Utility Types (`Partial`, `Pick`, `Omit`, `Record`).

## 4. Production Anti-Patterns
**Anti-Pattern 1: Leaving `"strict": false` in `tsconfig.json`**
Without `strict: true`, `null` and `undefined` slip into every `string` variable, defeating the main reason to use TypeScript.

**Anti-Pattern 2: Copy-pasting DTO interfaces instead of using `Omit`/`Partial`**
Duplicated interfaces silently diverge when columns are added or renamed in the database.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences how Generics (<T>) and Utility Types like Pick/Omit/Partial eliminate duplicate DTO definitions while keeping strict: true safety intact.
