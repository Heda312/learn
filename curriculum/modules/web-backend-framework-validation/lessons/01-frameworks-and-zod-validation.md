# Express, Fastify, Hono, NestJS & Zod Schema Validation

## 1. The Real-World Problem
Writing raw `node:http` routing by hand works for learning, but in a 40-endpoint product you quickly drown in boilerplate: manual URL regexes, repetitive `if (typeof body.title !== 'string')`, and inconsistent error shapes. Meanwhile, an attacker sends `{ "title": "Hi", "isAdmin": true }` and your handler blindly saves `isAdmin: true`!

## 2. How It Works Under the Hood
**Simple Analogy (Front-Door Security with a Printed Checklist):**
A **Backend Framework** (Express, Fastify, Hono) gives you the restaurant building, routing tables, and middleware conveyor belt out of the box. **Zod** is the front-door bouncer holding an exact checklist:
1. Checks every required field and type (`z.string().min(3)`, `z.enum(['todo','done'])`).
2. **Coerces** query strings (`?limit=10` -> number `10`).
3. **Strips** uninvited extra keys (`isAdmin: true` is thrown in the trash!).
4. In TypeScript, `z.infer<typeof CreateTaskSchema>` automatically generates your TypeScript type—one single source of truth!

**Choosing a Framework (and Bridge from Python):**
- **Express.js** (like Flask): minimal, massive ecosystem, easy to start.
- **Fastify / Hono** (like FastAPI): modern, ultra-fast, first-class TypeScript & schema support.
- **NestJS (Enterprise, Optional)**: structured OOP with `@Controller()`, `@Injectable()`, Modules, Dependency Injection, and `@UseGuards()`—very familiar if you enjoy OOP architecture!

```mermaid
flowchart LR
    Req["HTTP Body / Query
(Untrusted Strings & JSON)"] --> Zod["Zod Schema
.safeParse()"]
    Zod -- "Invalid" --> Err["422 JSON Error
{ code: 'VALIDATION_ERROR', details }"]
    Zod -- "Valid + Stripped" --> DTO["Clean Typed DTO
Safe for Service Layer"]
```

```step-through
{
  "title": "Zod Boundary Validation & Unknown-Key Stripping",
  "steps": [
    {
      "label": "1. Define Schema Once",
      "state": "CreateTask = z.object({ title: z.string().min(3), priority: z.enum(['low','high']) })",
      "note": "Both runtime validation and static TS type derive from this single schema."
    },
    {
      "label": "2. Parse Untrusted Input",
      "state": "input = { title: 'Fix bug', priority: 'high', role: 'ADMIN' }",
      "note": "Attacker attempted Mass Assignment by adding `role: 'ADMIN'`."
    },
    {
      "label": "3. Output Clean DTO",
      "state": "result = { success: true, data: { title: 'Fix bug', priority: 'high' } }",
      "note": "`role` was stripped automatically; downstream code only sees verified fields."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Validate EVERY external boundary** (request body, query params, path params, `.env`, third-party webhooks).
- **Do NOT re-validate** the same object 4 times between internal private helper functions—validate once at the boundary, then trust TypeScript internally.

## 4. Production Anti-Patterns
**Anti-Pattern 1: `Boolean(req.query.done)`**
`'false'` is a non-empty string, so `Boolean('false') === true`! Always validate `'true' | 'false'` explicitly.

**Anti-Pattern 2: Spreading raw `req.body` directly into database updates**
```javascript
// BAD: attacker can send { role: 'ADMIN' }!
repo.update(id, req.body);

// GOOD: pass only schema-validated data
const parsed = updateSchema.safeParse(req.body);
if (!parsed.success) throw new ValidationError(parsed.error);
repo.update(id, parsed.data);
```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why schema validation (like Zod) at the API boundary is still mandatory even in a strict TypeScript project, and how stripping unknown fields protects your service.
