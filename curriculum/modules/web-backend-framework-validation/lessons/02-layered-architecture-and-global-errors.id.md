# Arsitektur Berlapis (Routes, Controllers, Services) & Global Error Handling

## 1. Masalah di Dunia Nyata
Menumpuk routing, validasi, aturan bisnis, dan query database di dalam satu file `server.ts` 800 baris membuat setiap perubahan berisiko tinggi: Anda tidak bisa mengetes logika bisnis tanpa menyalakan server HTTP, dan tiap endpoint mengembalikan format error berbeda-beda (`{ msg }`, `{ error }`, atau HTML mentah).

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Restoran yang Terorganisir):**
- **Routes (`routes/`) = Buku Menu:** Memetakan `POST /tasks` ke konter yang tepat dan memasang middleware validasi.
- **Controllers (`controllers/`) = Kasir / Pelayan:** Membaca `req` HTTP, menyerahkan pesanan bersih ke dapur, lalu mengemas hasil dapur ke `res` HTTP (`201`, `200`). Tidak pernah ikut memasak!
- **Services (`services/`) = Koki (Class OOP):** Memegang semua aturan bisnis (mis. "task yang sudah selesai tidak boleh balik ke draft"). Tidak tahu apa itu HTTP—menerima object polos, mengembalikan data polos, atau melempar `AppError`!
- **Global Error Handler (`errors/`) = Manajer:** Menangkap semua error di satu tempat terpusat dan mengirim format JSON seragam `{ success: false, error: { code, message, details } }`.

```mermaid
flowchart LR
    R["Route
(URL + Method + Skema)"] --> C["Controller
(Adaptor HTTP Req/Res)"]
    C --> S["Service (Class OOP)
(Logika Bisnis Murni)"]
    S --> Repo["Repository
(Penyimpanan Data)"]
    S -. "lempar AppError" .-> GEH["Global Error Handler
Format JSON Konsisten"]
```

```step-through
{
  "title": "Centralized Error Flow from Service to Client",
  "steps": [
    {
      "label": "1. Service Melempar Domain Error",
      "state": "throw new AppError('NOT_FOUND', 'Task 99 not found', 404)",
      "note": "Service tetap bebas dari `res.writeHead`—cukup melempar error bertipe."
    },
    {
      "label": "2. Global Error Handler Menangkap",
      "state": "if (err instanceof AppError) -> status=404; else -> log(err), status=500",
      "note": "Error operasional 4xx mengirim pesan aman; error 500 tak terduga menyembunyikan stack trace."
    },
    {
      "label": "3. Amplop JSON Seragam Dikirim",
      "state": "{ success: false, error: { code: 'NOT_FOUND', message: 'Task 99 not found' } }",
      "note": "Frontend & aplikasi mobile cukup membuat SATU parser error untuk seluruh API."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan Routes -> Controllers -> Services** untuk backend mana pun yang memiliki >3 endpoint atau aturan bisnis nyata.
- **Hindari over-engineering 6+ lapisan abstraksi** untuk aplikasi CRUD sederhana—3 lapisan bersih + schemas + errors sudah sangat ideal.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Menelan error dengan `catch (e) {}` kosong**
Kegagalan senyap membuat klien menggantung atau menerima `200 OK` palsu. Selalu teruskan error ke Global Error Handler.

**Anti-Pattern 2: Mengirim `err.stack` di respons HTTP**
Stack trace membocorkan path server, versi library, dan potongan query ke penyerang.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa logika bisnis harus diletakkan di Service daripada Controller, dan bagaimana Global Error Handler mencegah kebocoran stack trace sekaligus menjaga format JSON error konsisten.
