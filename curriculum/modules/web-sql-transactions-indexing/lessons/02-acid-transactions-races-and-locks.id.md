# Transaksi ACID, Race Condition Read-Modify-Write & Lock Contention SQLite

## 1. Masalah di Dunia Nyata
Saat promo gift-card akhir pekan, sebuah API transfer wallet mengalami tiga bug produksi yang mahal secara bersamaan:
1. **Race condition double-spend:** Pengguna yang mengklik "Kirim \$8" dua kali secara paralel dari wallet bersaldo \$10 berhasil mengkredit penerima sebesar **\$16**, karena kedua request menjalankan `SELECT balance_cents` di JavaScript, keduanya melihat `1000 >= 800`, dan keduanya mengeksekusi debit/kredit tanpa syarat.
2. **Torn partial writes (penulisan parsial terpotong):** Saat proses insert kredit penerima melempar error setelah debit pengirim sukses, saldo pengirim raib begitu saja karena kedua statement dijalankan sebagai auto-commit terpisah alih-alih satu transaksi atomik.
3. **Crash `SQLITE_BUSY: database is locked`:** Saat trafik melonjak, handler yang membuka transaksi dalam mode default `DEFERRED` atau melakukan `await` ke panggilan webhook eksternal di dalam write transaction yang terbuka mengunci semua writer lain dan membuat request gagal dengan 500 yang tidak tertangani.

## 2. Cara Kerja di Balik Layar
Database relasional menjamin properti **ACID** lintas beberapa statement hanya jika kamu mengelompokkannya dalam transaksi eksplisit (`BEGIN ... COMMIT` / `ROLLBACK`):
- **Atomicity (`ALL or NOTHING`):** Membungkus debit, kredit, dan penulisan entri ledger dalam satu transaksi memastikan bahwa jika *salah satu* statement gagal, pemanggilan `ROLLBACK` di blok `catch` membatalkan semua perubahan sebelumnya. Tanpa `ROLLBACK`, koneksi SQLite tetap terjebak di dalam transaksi terbuka, membuat request berikutnya pada koneksi yang sama gagal dengan `cannot start a transaction within a transaction`.
- **Menghentikan Race Condition Read-Modify-Write:** Jangan pernah mengandalkan pengecekan JS `if (row.balance_cents >= amount)` terpisah yang diikuti `UPDATE` buta. Gabungkan **`BEGIN IMMEDIATE`** dengan **atomic conditional `UPDATE`**:
  ```sql
  UPDATE wallets
  SET balance_cents = balance_cents - ?
  WHERE id = ? AND balance_cents >= ?;
  ```
  SQLite mengevaluasi predikat saldo dan mengurangi baris tersebut di bawah write lock dalam satu langkah yang tak terpisahkan. Periksa `result.changes === 1`: jika `0`, segera lakukan rollback dan kembalikan `409 Conflict` (`Insufficient funds`).
- **`BEGIN` (`DEFERRED`) vs `BEGIN IMMEDIATE`:**
  - `BEGIN` polos memulai transaksi `DEFERRED` yang tidak mengambil lock sampai `SELECT` pertama (shared read lock) dan baru mencoba naik ke write lock pada `UPDATE`/`INSERT` pertama. Jika dua koneksi sama-sama membaca lebih dulu lalu mencoba upgrade ke write lock, SQLite mendeteksi deadlock snapshot-upgrade dan **langsung mengembalikan `SQLITE_BUSY` tanpa menunggu `busy_timeout`**!
  - `BEGIN IMMEDIATE` mengambil reserved write lock sejak awal sebelum membaca baris apa pun, sehingga writer yang bersaing menunggu dengan rapi hingga batas `PRAGMA busy_timeout` alih-alih langsung gagal.
- **Pragma Koneksi SQLite Wajib:** Setel ketiga pragma ini sekali tepat setelah membuka `DatabaseSync(filePath)`:
  1. `PRAGMA journal_mode = WAL;` — Write-Ahead Logging memungkinkan reader konkuren membaca snapshot yang sudah di-commit tanpa memblokir writer (dan sebaliknya).
  2. `PRAGMA busy_timeout = 3000;` — Membuat writer yang bersaing mencoba ulang hingga 3.000 ms sebelum memunculkan `SQLITE_BUSY` (`err.errcode === 5`).
  3. `PRAGMA foreign_keys = ON;` — SQLite menonaktifkan penegakan foreign key **secara default** di setiap koneksi baru kecuali kamu mengaktifkan pragma ini secara eksplisit!

```mermaid
sequenceDiagram
    participant R1 as Request A (transfer $8)
    participant R2 as Request B (transfer $8)
    participant DB as SQLite (WAL + BEGIN IMMEDIATE)
    Note over DB: Wallet w1 mulai dengan 1000 sen ($10)
    R1->>DB: BEGIN IMMEDIATE (memperoleh write lock)
    R2->>DB: BEGIN IMMEDIATE (menunggu via busy_timeout)
    R1->>DB: UPDATE wallets SET balance_cents = balance_cents - 800 WHERE id='w1' AND balance_cents >= 800
    DB-->>R1: changes = 1 (w1 kini 200)
    R1->>DB: Kredit w2 +800 & INSERT ledger_entries -> COMMIT
    Note over DB: Write lock dilepas; R2 terbangun
    R2->>DB: UPDATE wallets SET balance_cents = balance_cents - 800 WHERE id='w1' AND balance_cents >= 800
    DB-->>R2: changes = 0 (200 < 800)
    R2->>DB: ROLLBACK -> HTTP 409 Insufficient funds
```

```step-through
{
  "title": "Mencegah Double-Spend & SQLITE_BUSY pada Transfer Konkuren",
  "steps": [
    {
      "label": "1. Hardening Koneksi saat Startup",
      "state": "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;",
      "note": "WAL memisahkan reader dari writer, foreign_keys memblokir baris anak yatim (orphan), dan busy_timeout membuat writer mengantre dengan rapi."
    },
    {
      "label": "2. Validasi Sebelum Mengunci",
      "state": "Cek sintaks JSON (400), amountCents > 0 & fromId !== toId (422) di JS sebelum BEGIN IMMEDIATE",
      "note": "Jaga durasi write lock sesingkat mungkin—jangan pernah mengambil write lock DB untuk request cacat atau panggilan HTTP eksternal."
    },
    {
      "label": "3. Conditional Debit Atomik di Dalam BEGIN IMMEDIATE",
      "state": "Request A: changes = 1 (saldo 1000 -> 200); Request B menunggu lock, lalu melihat saldo 200 -> changes = 0",
      "note": "Karena BEGIN IMMEDIATE mengurutkan writer dan WHERE balance_cents >= ? berjalan atomik, Request B tidak bisa melakukan double-spend."
    },
    {
      "label": "4. Commit Dulu, I/O Eksternal Belakangan",
      "state": "COMMIT melepas write lock (<1 ms), BARU await fetch(auditUrl, { signal: AbortSignal.timeout(400) })",
      "note": "Sekalipun webhook audit downstream hang selama 400 ms, writer lain tetap lancar tanpa memicu badai SQLITE_BUSY."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Batas satu writer aktif (single-writer ceiling):** Bahkan dalam mode `WAL`, SQLite hanya mengizinkan **satu writer aktif pada satu waktu** di satu mesin. Untuk layanan web single-node dengan transaksi singkat berdurasi milidetik (puluhan ribu read/detik dan ratusan hingga beberapa ribu write/detik), SQLite sangat cepat dan sederhana. Ketika kamu butuh skalabilitas penulisan horizontal multi-node atau writer konkuren tingkat baris lintas banyak server aplikasi, migrasilah ke RDBMS client-server seperti PostgreSQL (`SELECT ... FOR UPDATE`).
- **Persyaratan filesystem lokal:** Mode `WAL` SQLite bergantung pada file shared-memory (`-shm`) dan write-ahead (`-wal`) di penyimpanan POSIX/NTFS lokal; **jangan** menjalankan SQLite WAL di atas mount jaringan NFS/SMB di mana file locking tidak andal.
- **`busy_timeout` adalah peredam kejut, bukan sihir tak terbatas:** Jika lock benar-benar bertahan melebihi `busy_timeout`, tangkap `err.errcode === 5` (`database is locked`) dan kembalikan `503 Service Unavailable` yang telah disanitasi agar klien bisa retry dengan backoff tanpa membocorkan stack trace.

## 4. Anti-Pattern di Produksi
1. **Pengecekan saldo read-modify-write di JavaScript:**
   ```js
   // Buruk: dua request paralel sama-sama membaca saldo 1000 dan sama-sama mendebit 800
   const row = db.prepare("SELECT balance_cents FROM wallets WHERE id = ?").get(fromId);
   if (row.balance_cents < amountCents) return sendJson(res, 409, { error: "Insufficient funds" });
   db.prepare("UPDATE wallets SET balance_cents = ? WHERE id = ?").run(row.balance_cents - amountCents, fromId);

   // Baik: BEGIN IMMEDIATE + conditional UPDATE atomik dalam satu transaksi
   db.exec("BEGIN IMMEDIATE");
   try {
     const debit = db.prepare(
       "UPDATE wallets SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?"
     ).run(amountCents, fromId, amountCents);
     if (debit.changes !== 1) throw Object.assign(new Error("Insufficient funds"), { code: "INSUFFICIENT_FUNDS" });
     db.prepare("UPDATE wallets SET balance_cents = balance_cents + ? WHERE id = ?").run(amountCents, toId);
     db.exec("COMMIT");
   } catch (err) {
     db.exec("ROLLBACK");
     throw err;
   }
   ```
2. **Melakukan `await` request HTTP eksternal di dalam transaksi SQLite yang terbuka:**
   ```js
   // Buruk: menahan exclusive write lock selama I/O jaringan lambat -> insiden SQLITE_BUSY
   db.exec("BEGIN IMMEDIATE");
   debitAndCredit();
   await fetch(auditWebhookUrl, { method: "POST", body });
   db.exec("COMMIT");

   // Baik: commit dalam <1 ms, lalu panggil layanan eksternal di luar lock
   db.exec("BEGIN IMMEDIATE");
   try {
     debitAndCredit();
     db.exec("COMMIT");
   } catch (err) {
     db.exec("ROLLBACK");
     throw err;
   }
   await fetch(auditWebhookUrl, { method: "POST", body, signal: AbortSignal.timeout(400) });
   ```
3. **Lupa memanggil `ROLLBACK` di `catch` atau lupa `PRAGMA foreign_keys = ON`:**
   ```js
   // Buruk: membiarkan transaksi tetap terbuka setelah error; foreign key diam-diam tidak ditegakkan
   db.exec("BEGIN IMMEDIATE");
   try {
     runWrites();
     db.exec("COMMIT");
   } catch (err) {
     return sendJson(res, 500, { error: err.stack });
   }

   // Baik: aktifkan PRAGMA foreign_keys = ON saat startup, selalu ROLLBACK jika masih dalam tx, sanitasi error
   db.exec("PRAGMA foreign_keys = ON");
   // Di dalam catch: cek status tx dan jalankan ROLLBACK sebelum mengembalikan JSON tersanitasi
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa membaca saldo wallet di JavaScript lalu menjalankan statement UPDATE terpisah memungkinkan dua request konkuren melakukan double-spend, serta bagaimana transaksi atomik atau conditional UPDATE mencegahnya.
