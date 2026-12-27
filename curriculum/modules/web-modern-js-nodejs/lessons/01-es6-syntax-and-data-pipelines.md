# ES6+ Syntax & Immutable Data Pipelines

## 1. The Real-World Problem
A junior backend engineer writes an order-summary helper that sorts an array of cached products and applies a member discount in place (`product.price *= 0.9`). In local tests it looks fine, but in production every non-member user suddenly sees discounted prices—and every subsequent request discounts the price by another 10% until items cost $0!

## 2. How It Works Under the Hood
**Simple Analogy (Photocopy vs. Original Document):**
Think of an object or array in memory like an original contract sitting in a shared filing cabinet. In JavaScript (just like Python lists and dicts!), `const copy = original` does **not** photocopy the paper—it just hands you another pointer to the exact same sheet. If you scribble on it, everyone sees your scribble. Using **spread** (`{ ...obj }`, `[...arr]`) and **immutable array methods** (`map`, `filter`, `reduce`, `find`) makes a fresh photocopy before editing.

**Bridge from Python & OOP:**
| Concept | Python | Modern JavaScript (ES6+) |
| :--- | :--- | :--- |
| Immutable binding | Convention (`UPPER_CASE`) | `const` (cannot reassign; use `let` only when reassigning) |
| Lambda / short fn | `lambda x: x * 2` | `(x) => x * 2` (Arrow function) |
| String formatting | `f"Hello {name}"` | `` `Hello ${name}` `` (Template literal) |
| Dict/List unpack | `a, *rest = items` | `const [a, ...rest] = items` / `const { id, ...meta } = user` |
| List comprehension | `[u['name'] for u in users if u['active']]` | `users.filter(u => u.active).map(u => u.name)` |

```mermaid
flowchart LR
    A["Raw JSON Array
(untouched)"] --> B["filter()
Keep active orders"]
    B --> C["map()
Shape DTO with destructuring & spread"]
    C --> D["reduce()
Aggregate totals by category"]
    D --> E["Clean Immutable Report"]
```

```step-through
{
  "title": "Immutable ES6+ Pipeline Step-by-Step",
  "steps": [
    {
      "label": "1. Destructure & Spread Safely",
      "state": "const { price, ...rest } = item; const next = { ...rest, price: price * 0.9 }",
      "note": "Creates a brand-new object so the cached original item in memory is never mutated."
    },
    {
      "label": "2. filter() Keeps Matching Rows",
      "state": "orders.filter(({ status }) => status === 'paid')",
      "note": "Destructures status directly in the parameter list and returns a new array of paid orders."
    },
    {
      "label": "3. map() Transforms Shape",
      "state": ".map(({ id, amount }) => ({ id, label: `Order #${id}`, amount }))",
      "note": "Uses template literals and shorthand properties to project clean output objects."
    },
    {
      "label": "4. reduce() Aggregates with Initial Value",
      "state": ".reduce((sum, row) => sum + row.amount, 0)",
      "note": "Always pass an initial accumulator (0 or {}) so empty arrays never throw TypeError."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use `map`/`filter`/`reduce` + spread** for API payloads, DTO shaping, and arrays up to tens of thousands of items: code is declarative, readable, and bug-resistant.
- **Avoid chaining 5+ `.map().filter()` passes** over multi-million-row datasets in hot loops because each step allocates an intermediate array; use a single `for...of` loop or streaming iterator there.
- **Remember spread is shallow:** `{ ...user }` only copies top-level keys. Nested objects (`user.address`) still share references—use `structuredClone(user)` when you need a true deep copy.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Using `var` or mutating `.sort()` on shared state**
```javascript
// BAD: sort() mutates cachedProducts in place!
const cheapest = cachedProducts.sort((a, b) => a.price - b.price);

// GOOD: copy first with spread (or .toSorted() in Node 20+)
const cheapest = [...cachedProducts].sort((a, b) => a.price - b.price);
```

**Anti-Pattern 2: Using `||` instead of `??` for numeric defaults**
```javascript
// BAD: 0 is falsy, so discount=0 silently becomes 10!
const discount = input.discount || 10;

// GOOD: nullish coalescing only falls back on null or undefined
const discount = input.discount ?? 10;
```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why mutating a shared array or object in place with push/sort causes subtle bugs in backend handlers, and how const, spread, and map/filter/reduce prevent it.
