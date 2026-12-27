# Relational Modeling (1:1, 1:N, M:N), Core SQL & Indexing

## 1. The Real-World Problem
Storing tasks in a JavaScript array vanishes every time the server restarts. Moving to SQL without understanding Foreign Keys or Indexes leads to a second disaster: orphan tasks belonging to deleted users, and `GET /tasks?userId=42` taking 4 seconds because the database scans all 2 million rows one by one.

## 2. How It Works Under the Hood
**Simple Analogy (Library Catalog & Index Cards):**
- **Tables & Primary Key (`id`)**: Each table is a neat filing cabinet (`users`, `tasks`); the **Primary Key** is the unique barcode sticker on every folder.
- **Foreign Key (`tasks.user_id -> users.id`)**: A strict cross-reference stamp. You cannot file a task under User #999 if User #999 does not exist!
- **Relationships**:
  - **1:1**: `users` <-> `user_profiles` (unique FK).
  - **1:N**: One `user` has many `tasks` (`tasks.user_id` points to `users.id`).
  - **M:N**: Many `tasks` have many `tags` -> solved with a **junction table** `task_tags(task_id, tag_id)`.
- **B-Tree Index**: Like the alphabetical index at the back of a 1,000-page textbook. Instead of flipping every single page (**Full Table Scan**, O(N)), the database jumps straight to page 412 in ~3 hops (**Index Seek**, O(log N))!

```mermaid
erDiagram
    USERS ||--o{ TASKS : owns
    TASKS ||--o{ TASK_TAGS : has
    TAGS ||--o{ TASK_TAGS : categorizes
    USERS {
        int id PK
        string email UK
        string name
    }
    TASKS {
        int id PK
        int user_id FK
        string title
        string status
    }
    TAGS {
        int id PK
        string name UK
    }
    TASK_TAGS {
        int task_id FK
        int tag_id FK
    }
```

```step-through
{
  "title": "How SQL Executes a Filtered, Joined, Paginated Query",
  "steps": [
    {
      "label": "1. FROM & JOIN",
      "state": "FROM tasks t INNER JOIN users u ON u.id = t.user_id",
      "note": "Combines each task with its owner row using the foreign key relationship."
    },
    {
      "label": "2. WHERE (Uses B-Tree Index!)",
      "state": "WHERE t.user_id = $1 AND t.status = 'todo'",
      "note": "An index on tasks(user_id) jumps directly to that user's rows without scanning everyone else's tasks."
    },
    {
      "label": "3. ORDER BY + LIMIT/OFFSET",
      "state": "ORDER BY t.created_at DESC LIMIT 10 OFFSET 0",
      "note": "Sorts matching rows deterministically and slices just the requested page."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Index Foreign Keys and frequent `WHERE`/`ORDER BY` columns**—this single habit solves 80% of beginner SQL slowness.
- **Do NOT index every column blindly:** every extra index slows down `INSERT`/`UPDATE`/`DELETE` and consumes RAM/disk.

## 4. Production Anti-Patterns
**Anti-Pattern 1: String interpolation in SQL (SQL Injection!)**
```javascript
// BAD: Attacker passes "' OR '1'='1" and dumps all data!
db.query(`SELECT * FROM users WHERE email = '${email}'`);

// GOOD: Always use parameterized placeholders
db.query("SELECT * FROM users WHERE email = $1", [email]);
```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why storing a foreign key user_id on tasks (1:N) with a B-Tree index is faster and safer than storing a comma-separated list of task IDs inside the users table.
