# ORM (Drizzle & Prisma), Migrasi, Seeding & Mengatasi N+1

## 1. Masalah di Dunia Nyata
Seorang developer menjalankan `ALTER TABLE tasks ADD COLUMN priority TEXT;` secara manual di database laptopnya, lalu men-deploy kode baru ke produksi—seketika aplikasi crash karena tabel PostgreSQL produksi tidak punya kolom `priority`! Di saat yang sama, loop ORM-nya diam-diam menembak 201 query SQL hanya untuk membuka satu halaman (N+1).

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Git untuk Skema Database Anda):**
- **ORM (Drizzle ORM / Prisma)**: Penerjemah type-safe antara object TypeScript dan SQL terparameterisasi (mirip SQLAlchemy di Python). Drizzle sangat dekat dengan SQL asli (`db.select().from(tasks).where(eq(tasks.userId, id))`); Prisma memakai file deklaratif `schema.prisma`.
- **Migrations**: Persis seperti **commit Git untuk tabel database**. Setiap file migrasi (`001_create_users.sql`, `002_create_tasks.sql`) dicatat di tabel `_migrations` sehingga laptop tim dan server produksi selalu menerapkan perubahan yang sama persis secara berurutan.
- **Seeding**: Script idempoten (`ON CONFLICT DO NOTHING`) yang mengisi data awal dev/testing tanpa error jika dijalankan ulang.
- **Transactions (`BEGIN` -> `COMMIT` / `ROLLBACK`)**: Amplop "semua sukses atau semua batal". Jika langkah ke-2 gagal, langkah ke-1 otomatis dibatalkan.

```mermaid
sequenceDiagram
    participant App as Node.js API
    participant DB as PostgreSQL / SQLite
    Note over App,DB: BURUK: N+1 (1 + 50 = 51 round-trip!)
    App->>DB: SELECT * FROM users (50 baris)
    loop 50 kali!
        App->>DB: SELECT * FROM tasks WHERE user_id = ?
    end
    Note over App,DB: BAIK: 1 JOIN atau 2 Query Batch!
    App->>DB: SELECT u.*, t.* FROM users u LEFT JOIN tasks t ON t.user_id = u.id
    DB-->>App: Semua user + task dalam 1 round-trip
```

```step-through
{
  "title": "Idempotent Migration Runner Lifecycle",
  "steps": [
    {
      "label": "1. Pastikan Tabel _migrations Ada",
      "state": "CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT)",
      "note": "Mencatat versi migrasi mana saja yang sudah pernah dieksekusi."
    },
    {
      "label": "2. Saring Migrasi yang Belum Dijalankan",
      "state": "pending = allMigrations.filter(m => !appliedSet.has(m.id))",
      "note": "Menjalankan ulang migration runner saat startup aman dan melewati file yang sudah terpasang."
    },
    {
      "label": "3. Terapkan Masing-Masing dalam Transaksi",
      "state": "BEGIN -> jalankan SQL -> INSERT INTO _migrations -> COMMIT (atau ROLLBACK jika gagal)",
      "note": "Menjamin skema tidak pernah rusak setengah jalan apabila migrasi error di tengah."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan ORM (Drizzle/Prisma)** untuk 90% query CRUD & relasional agar mendapat keamanan TypeScript dan proteksi SQL injection otomatis.
- **Turun ke raw parameterized SQL** untuk query analitik kompleks, window function, atau CTE besar saat abstraksi ORM terasa kaku.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Menjalankan query di dalam loop `for` (N+1)**
Selalu aktifkan log SQL ORM saat development untuk melihat jumlah query sebenarnya!

**Anti-Pattern 2: Mengedit file migrasi yang sudah di-deploy**
Begitu migrasi sudah dijalankan di staging/produksi, SELALU buat file migrasi baru (`003_add_priority.sql`) daripada mengubah `001`.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat apa itu masalah query N+1 saat menampilkan daftar user beserta task-nya, dan bagaimana SQL JOIN atau batched IN query menghilangkannya.
