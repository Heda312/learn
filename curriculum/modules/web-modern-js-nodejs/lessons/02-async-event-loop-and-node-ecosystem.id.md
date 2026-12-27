# Asynchronous JavaScript, Event Loop & Ekosistem Node.js

## 1. Masalah di Dunia Nyata
Sebuah API Node.js mampu melayani 500 request per detik dengan mulus—sampai seseorang menambahkan fitur membaca katalog JSON 20 MB memakai `fs.readFileSync()` di dalam handler. Seketika itu juga, request `/health` dan `/login` dari semua pengguna lain ikut macet 400 ms, padahal mereka sama sekali tidak menyentuh file tersebut.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Satu Barista, Banyak Mesin Kopi):**
Bayangkan kedai kopi dengan **hanya satu barista** (single main thread JavaScript di Node.js) dan **banyak mesin otomatis** (network socket & disk I/O di OS/libuv).
- **Blocking (Sync):** Barista menekan tombol mesin espresso lalu melongo diam menatap mesin selama 30 detik sementara 20 pelanggan lain mengantre.
- **Non-Blocking (Async / Event Loop):** Barista menyalakan mesin, memberi pelanggan bel antrean (**Promise**), lalu langsung melayani pelanggan berikutnya. Begitu kopi matang, Event Loop memanggil barista untuk menyerahkan hasilnya.

**Jembatan dari Python:**
- `async/await` di JS sangat mirip dengan `asyncio` di Python, bedanya **Event Loop selalu aktif otomatis di Node.js**—Anda tidak perlu menulis `asyncio.run()`.
- `package.json` setara dengan `pyproject.toml` + `requirements.txt`, dan `npm`/`pnpm` setara dengan `pip`/`uv`. Mengatur `"type": "module"` mengaktifkan `import`/`export` standar (ES Modules).

```mermaid
sequenceDiagram
    participant CS as Call Stack (1 Barista)
    participant IO as OS / libuv (Async I/O)
    participant MQ as Microtask Queue (Promises)
    participant TQ as Task Queue (Timers / I/O)
    CS->>IO: fetch(url) / fs.readFile()
    Note over CS: Langsung melayani request lain!
    IO-->>TQ: Byte respons siap
    IO-->>MQ: Promise selesai (.then / lanjut await)
    MQ->>CS: Event Loop menguras SEMUA microtask dulu
    TQ->>CS: Baru menjalankan macrotask berikutnya
```

```step-through
{
  "title": "Event Loop Execution Order (Sync vs Microtask vs Macrotask)",
  "steps": [
    {
      "label": "1. Kode Sinkron di Call Stack Berjalan Dulu",
      "state": "console.log('start') -> mencetak 'start'",
      "note": "Semua baris sinkron pada giliran saat ini harus selesai sebelum Event Loop mengecek antrean apa pun."
    },
    {
      "label": "2. Pekerjaan Async Didaftarkan",
      "state": "setTimeout(cb, 0) -> Timer Queue; Promise.resolve().then(fn) -> Microtask Queue",
      "note": "Kedua callback tidak langsung jalan; keduanya menunggu di antrean masing-masing."
    },
    {
      "label": "3. Microtask Queue Dikuras Sampai Habis",
      "state": "fn() berjalan -> mencetak 'promise'",
      "note": "Promise dan lanjutan await selalu dijalankan SEBELUM callback setTimeout/setImmediate."
    },
    {
      "label": "4. Macrotask Queue Berjalan Berikutnya",
      "state": "cb() berjalan -> mencetak 'timeout'",
      "note": "Setelah microtask kosong, Event Loop mengambil callback timer atau I/O berikutnya."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Node.js unggul untuk beban I/O-bound** (REST API, proxy, query database, CLI fetcher) di mana 95% waktu dipakai menunggu jaringan atau disk.
- **JANGAN jalankan komputasi CPU berat** (encoding video, training ML besar, loop hashing sinkron) di main thread; pindahkan ke Worker Threads atau service terpisah.
- **Gunakan `node:fs/promises` di semua kode runtime.** `fs.*Sync` hanya wajar dipakai sekali saat boot awal sebelum server menerima traffic.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: `forEach(async ...)` diam-diam tidak menunggu Promise**
```javascript
// BURUK: Promise dari saveItem tidak pernah ditunggu!
items.forEach(async (item) => {
  await saveItem(item);
});

// BAIK: berurutan pakai for...of, atau paralel pakai Promise.allSettled
for (const item of items) {
  await saveItem(item);
}
```

**Anti-Pattern 2: Lupa mengecek `res.ok` pada `fetch()`**
```javascript
// BURUK: halaman error 500 HTML memicu JSON SyntaxError yang membingungkan
const data = await (await fetch(url)).json();

// BAIK: cek status HTTP dan pasang timeout
const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const data = await res.json();
```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa memanggil fs.readFileSync atau loop CPU berat di dalam server Node.js membuat semua pengguna lain ikut macet, dan bagaimana Event Loop menjaga I/O async/await tetap non-blocking.
