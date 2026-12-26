# B-Tree Index, EXPLAIN QUERY PLAN & Menghilangkan Bottleneck N+1

## 1. Masalah di Dunia Nyata
Halaman riwayat pesanan merchant dimuat dalam **4 ms** di laptop developer dengan 200 baris data seed. Dua minggu setelah rilis—ketika tabel `orders` tumbuh melewati 250.000 baris—`GET /orders?tenantId=acme&limit=50` melonjak hingga **4,8 detik** pada p99 dan membuat CPU server API mentok di 100%.

Profiling mengungkap dua bug database yang saling memperparah dan sering tersembunyi pada dataset dev berukuran kecil:
1. Setiap request menjalankan **full table scan** ke seluruh 250.000 baris `orders` lalu mengurutkannya di buffer sementara karena tabel tidak memiliki composite index yang sesuai.
2. Setelah mengambil 50 pesanan, route melakukan loop di JavaScript dan menembakkan **50 query `SELECT` tambahan** ke `order_items` (pola klasik **N+1 query**), yang melipatgandakan jumlah round-trip query seiring ukuran halaman.

## 2. Cara Kerja di Balik Layar
SQLite menyimpan baris tabel di dalam **table B-Tree** yang terurut berdasarkan integer internal `rowid` (atau `INTEGER PRIMARY KEY`). Ketika sebuah query memfilter berdasarkan kolom non-primary seperti `tenant_id`, SQLite tidak memiliki jalan pintas—ia harus membaca setiap halaman dari awal sampai akhir (`SCAN orders`).

Sebuah **secondary B-Tree index** membentuk struktur pencarian terurut yang ringkas untuk memetakan nilai kolom terindeks ke `rowid` setiap baris yang cocok:
- **Composite Index & Aturan Leftmost-Prefix:** Index yang didefinisikan sebagai `CREATE INDEX idx_orders_tenant_created ON orders(tenant_id, created_at DESC)` mengurutkan key terlebih dahulu berdasarkan `tenant_id`, lalu *di dalam `tenant_id` yang sama*, berdasarkan `created_at DESC`—persis seperti buku telepon yang diurutkan menurut `(nama_belakang, nama_depan)`.
  - `WHERE tenant_id = ?` -> memakai kolom paling kiri (`SEARCH`).
  - `WHERE tenant_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 20` -> melompat langsung ke rentang yang cocok yang sudah terurut (`SEARCH ... USING INDEX`, **tanpa** `USE TEMP B-TREE FOR ORDER BY`).
  - `WHERE created_at >= ?` (melewati `tenant_id`) -> tidak dapat melompat ke irisan yang bersebelahan karena timestamp tersebar di semua tenant, sehingga memaksa `SCAN orders`.
- **Membaca `EXPLAIN QUERY PLAN`:** Awali setiap `SELECT` dengan `EXPLAIN QUERY PLAN` untuk memeriksa jalur akses persisnya sebelum dirilis:
  - `SCAN orders`: full table scan ($O(N)$ halaman).
  - `SEARCH orders USING INDEX idx_orders_tenant_created (tenant_id=? AND created_at>?)`: B-Tree seek ($O(\log N + K)$).
  - `USE TEMP B-TREE FOR ORDER BY`: SQLite terpaksa mengalokasikan dan mengurutkan baris secara manual karena urutan index tidak memenuhi `ORDER BY`.
- **Parameterized Prepared Statements (`?`):** Mengirim nilai pengguna lewat placeholder `?` mengompilasi syntax tree SQL *sebelum* mengikat nilai. Bahkan jika penyerang mengirim `acme' OR '1'='1`, SQLite membandingkan string literal tersebut secara apa adanya terhadap `tenant_id` alih-alih mengubah logika SQL.
- **Mengganti N+1 dengan Batched `IN (...)`:** Ambil 50 parent `orders` pada **query #1**, kumpulkan daftar `id`-nya, jalankan **query #2** (`SELECT ... FROM order_items WHERE order_id IN (?, ?, ...)` yang didukung index pada `order_items(order_id)`), lalu kelompokkan item anak di memori dengan `Map` JavaScript.

```mermaid
flowchart TD
    Q["GET /orders?tenantId=acme&limit=50"] --> Q1["Query 1: SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50"]
    Q1 --> IDX1["B-Tree Seek: idx_orders_tenant_created (tenant_id, created_at DESC)"]
    IDX1 --> IDS["Kumpulkan 50 order_id di JS (short-circuit jika kosong)"]
    IDS --> Q2["Query 2: SELECT * FROM order_items WHERE order_id IN (?, ..., ?)"]
    Q2 --> IDX2["B-Tree Seek: idx_order_items_order_id (order_id)"]
    IDX2 --> MAP["Kelompokkan item berdasarkan order_id di JS Map (total 2 query, bebas N+1)"]
```

```step-through
{
  "title": "Evolusi Query Planner: Full Scan + N+1 vs Composite Index + Batched Read",
  "steps": [
    {
      "label": "1. Tanpa Index (SCAN + Temp Sort)",
      "state": "EXPLAIN QUERY PLAN -> SCAN orders; USE TEMP B-TREE FOR ORDER BY",
      "note": "SQLite membaca seluruh 250.000 baris dari disk/cache dan mengurutkan semua baris yang cocok di memori sebelum menerapkan LIMIT 50."
    },
    {
      "label": "2. Urutan Kolom Salah (created_at, tenant_id)",
      "state": "WHERE tenant_id = 'acme' AND created_at >= 1700000000 -> memindai rentang timestamp besar lintas semua tenant",
      "note": "Menempatkan kolom range sebelum kolom kesetaraan (equality) merusak lompatan langsung ke tenant; selalu taruh filter equality sebelum kolom range/sort."
    },
    {
      "label": "3. Composite Index (tenant_id, created_at DESC)",
      "state": "EXPLAIN QUERY PLAN -> SEARCH orders USING INDEX idx_orders_tenant_created (tenant_id=? AND created_at>?)",
      "note": "SQLite melakukan satu B-Tree seek O(log N) langsung ke irisan acme yang sudah terurut dan berhenti segera setelah 50 baris—nol temp B-Tree sort."
    },
    {
      "label": "4. Hidrasi Child Secara Batch (Total 2 Query)",
      "state": "Query 1 mengembalikan 50 orders; Query 2 menjalankan WHERE order_id IN (?, ... x50) memakai idx_order_items_order_id",
      "note": "Alih-alih 1 + 50 = 51 round-trip SQL, endpoint cukup menjalankan 2 query terindeks terlepas dari ukuran halaman."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Write amplification & konsumsi disk:** Setiap secondary index harus diperbarui pada setiap `INSERT`, `UPDATE` terhadap kolom terindeks, dan `DELETE`. Menambahkan 10 index spekulatif pada tabel log yang padat penulisan akan memperlambat write dan membengkakkan page cache. Indeks hanya kolom yang benar-benar dibutuhkan pola query nyata dan telah diverifikasi dengan `EXPLAIN QUERY PLAN`.
- **Index tunggal ber-kardinalitas rendah:** Mengindeks kolom boolean seperti `is_deleted` secara terpisah jarang membantu jika 95% baris memiliki nilai yang sama; memindai tabel langsung sering kali lebih cepat daripada melompat-lompat antara halaman index dan halaman tabel.
- **Daftar `IN (...)` tanpa batas:** SQLite menerapkan batas maksimum bind-parameter (`SQLITE_MAX_VARIABLE_NUMBER`, umumnya 999 atau 32766). Selalu pasangkan query batch `IN (...)` dengan paginasi ketat (`LIMIT` dibatasi misalnya 50–100) atau pecah array ID besar menjadi beberapa chunk.

## 4. Anti-Pattern di Produksi
1. **Menginterpolasi input pengguna ke dalam string SQL (SQL injection + tanpa reuse query plan):**
   ```js
   // Buruk: penyerang mengirim "' OR '1'='1" dan membocorkan pesanan semua tenant
   const rows = db.prepare(`SELECT * FROM orders WHERE tenant_id = '${tenantId}'`).all();

   // Baik: bind parameter memisahkan struktur SQL dari data tidak tepercaya secara ketat
   const rows = db.prepare("SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?").all(tenantId, limit);
   ```
2. **Query N+1 untuk data anak di dalam loop JavaScript:**
   ```js
   // Buruk: 1 query untuk 50 pesanan + 50 query terpisah untuk item = 51 round-trip
   for (const order of orders) {
     order.items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
   }

   // Baik: 1 batched query IN (...) + pengelompokan O(N) di memori
   const placeholders = orders.map(() => "?").join(", ");
   const allItems = db.prepare(`SELECT * FROM order_items WHERE order_id IN (${placeholders})`).all(...orders.map((o) => o.id));
   const byOrder = new Map();
   for (const item of allItems) {
     if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
     byOrder.get(item.order_id).push(item);
   }
   ```
3. **Membungkus kolom terindeks dengan fungsi atau melewati kolom terdepan composite index:**
   ```sql
   -- Buruk: LOWER(email) menonaktifkan idx_users_email dan memaksa SCAN users
   SELECT id, email FROM users WHERE LOWER(email) = ?;

   -- Baik: normalisasi email menjadi huruf kecil saat write dan query kolom mentah terindeks
   SELECT id, email FROM users WHERE email = ?;
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa index pada (tenant_id, created_at) mempercepat query yang memfilter berdasarkan tenant_id saja atau kedua kolom sekaligus, tetapi tetap jatuh ke full table scan saat memfilter berdasarkan created_at saja.
