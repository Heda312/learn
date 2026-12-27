# Alur Middleware, Logging & Auth Guard

## 1. Masalah di Dunia Nyata
Anda memiliki 25 endpoint API. Menyalin kode logging, cek API-key, dan parsing JSON ke semua 25 handler hampir pasti membuat seseorang lupa memasang cek auth di endpoint ke-26—membocorkan data privat ke publik.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Pos Pemeriksaan Bandara):**
**Middleware Pipeline** persis seperti melewati pos pemeriksaan bandara sebelum naik pesawat (Route Handler):
1. **Meja Check-in (Request Logger):** Mencatat waktu kedatangan & tujuan, lalu mempersilakan lewat (`next()`).
2. **Pemeriksaan Keamanan / Imigrasi (Auth Middleware):** Mengecek tiket/token Anda. Jika tidak valid, Anda langsung ditolak di situ (**short-circuit**: kirim `401 Unauthorized` dan JANGAN panggil `next()`!).
3. **Pemindai Bagasi (Body Parser / Validator):** Memeriksa isi koper (`JSON.parse`). Jika rusak, tolak dengan `400`.
4. **Gate Keberangkatan (Route Handler):** Menjalankan logika bisnis dan mengirim respons akhir!

```mermaid
flowchart LR
    R["Request Masuk"] --> M1["1. Logger Middleware
panggil next()"]
    M1 --> M2{"2. Auth Middleware
Key Valid?"}
    M2 -- Tidak --> E401["Short-Circuit:
401 Unauthorized
(tanpa next!)"]
    M2 -- Ya --> M3["3. JSON Parser
panggil next()"]
    M3 --> H["4. Route Handler
Respons 200 / 201"]
```

```step-through
{
  "title": "Middleware Chain Execution & Short-Circuiting",
  "steps": [
    {
      "label": "1. Logger Berjalan Pertama",
      "state": "start = Date.now(); await next(); log(method, url, statusCode, ms)",
      "note": "Membungkus `await next()` memungkinkan logger menghitung durasi total setelah handler selesai."
    },
    {
      "label": "2. Auth Check Melakukan Short-Circuit Saat Gagal",
      "state": "if (!valid) { sendJson(res, 401, { error: 'Unauthorized' }); return; }",
      "note": "Langsung `return` menghentikan semua middleware dan route handler di belakangnya."
    },
    {
      "label": "3. Route Handler Mengirim Respons Akhir",
      "state": "sendJson(res, 200, { items })",
      "note": "Hanya request terautentikasi dan valid yang boleh menyentuh logika bisnis."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan middleware global** untuk kebutuhan lintas-endpoint (logging, request ID, CORS, JSON parser).
- **Gunakan middleware per-route** untuk auth/admin agar endpoint publik seperti `GET /health` atau `POST /auth/login` tetap dapat diakses.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Lupa `return` setelah mengirim respons error**
```javascript
// BURUK: tetap memanggil next() setelah 401 -> crash ERR_HTTP_HEADERS_SENT!
if (!token) { res.writeHead(401); res.end(); }
next();

// BAIK: langsung return
if (!token) { res.writeHead(401); res.end(); return; }
next();
```

**Anti-Pattern 2: Lupa memanggil `next()` di middleware pass-through**
Koneksi HTTP akan menggantung selamanya sampai klien atau load balancer terkena timeout.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat bagaimana mekanisme short-circuit middleware bekerja saat request tidak terautentikasi, dan apa yang terjadi pada klien jika middleware lupa memanggil next() atau menutup respons.
