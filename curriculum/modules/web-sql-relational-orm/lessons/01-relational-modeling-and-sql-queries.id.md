# Pemodelan Relasional (1:1, 1:N, M:N), SQL Dasar & Indexing

## 1. Masalah di Dunia Nyata
Menyimpan task di dalam array JavaScript akan hilang seketika setiap kali server restart. Pindah ke SQL tanpa memahami Foreign Key dan Index memunculkan masalah kedua: task yatim (orphan) milik user yang sudah dihapus, dan `GET /tasks?userId=42` memakan waktu 4 detik karena database memindai 2 juta baris satu per satu.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Lemari Perpustakaan & Indeks Halaman Buku):**
- **Tabel & Primary Key (`id`)**: Setiap tabel adalah lemari arsip (`users`, `tasks`); **Primary Key** adalah stiker barcode unik pada tiap map.
- **Foreign Key (`tasks.user_id -> users.id`)**: Stempel referensi ketat. Anda tidak bisa menyimpan task milik User #999 jika User #999 tidak ada di lemari `users`!
- **Jenis Relasi**:
  - **1:1**: `users` <-> `user_profiles` (FK unik).
  - **1:N**: Satu `user` punya banyak `tasks` (`tasks.user_id` merujuk ke `users.id`).
  - **M:N**: Banyak `tasks` punya banyak `tags` -> dihubungkan dengan **junction table** `task_tags(task_id, tag_id)`.
- **B-Tree Index**: Ibarat daftar indeks alfabet di belakang buku 1.000 halaman. Alih-alih membuka setiap halaman dari depan (**Full Table Scan**, O(N)), database langsung lompat ke halaman 412 dalam ~3 langkah (**Index Seek**, O(log N))!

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
      "note": "Menggabungkan setiap baris task dengan baris pemiliknya lewat relasi foreign key."
    },
    {
      "label": "2. WHERE (Memakai B-Tree Index!)",
      "state": "WHERE t.user_id = $1 AND t.status = 'todo'",
      "note": "Index pada tasks(user_id) langsung melompat ke baris milik user tersebut tanpa memindai data user lain."
    },
    {
      "label": "3. ORDER BY + LIMIT/OFFSET",
      "state": "ORDER BY t.created_at DESC LIMIT 10 OFFSET 0",
      "note": "Mengurutkan hasil secara deterministik lalu memotong hanya halaman yang diminta."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Pasang index pada Foreign Key dan kolom `WHERE`/`ORDER BY` yang sering dipakai**—kebiasaan ini menyelesaikan 80% masalah SQL lambat.
- **JANGAN memasang index di semua kolom sembarangan:** tiap index tambahan memperlambat `INSERT`/`UPDATE`/`DELETE` dan menambah beban disk/RAM.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Interpolasi string pada SQL (SQL Injection!)**
```javascript
// BURUK: Penyerang mengirim "' OR '1'='1" dan menguras seluruh database!
db.query(`SELECT * FROM users WHERE email = '${email}'`);

// BAIK: Selalu gunakan parameterized placeholder
db.query("SELECT * FROM users WHERE email = $1", [email]);
```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa menyimpan foreign key user_id pada tabel tasks (1:N) disertai B-Tree index jauh lebih cepat dan aman dibandingkan menyimpan daftar ID task dipisahkan koma di tabel users.
