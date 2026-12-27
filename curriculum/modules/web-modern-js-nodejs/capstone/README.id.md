# Mini Capstone: Public API Fetch, Filter & Local JSON CLI Exporter

Bangun script CLI Node.js ESM lengkap (`exporter.mjs`) yang mengambil data dari API publik, memfilter & mentransformasi data secara immutable, lalu menyimpannya sebagai laporan JSON lokal.

## Kriteria Penerimaan (`exporter.mjs`)
Ekspor `exportFilteredPosts({ apiUrl, outputPath, userId = null, keyword = "", timeoutMs = 2000 })`:
1. Validasi `apiUrl` dan `outputPath` adalah string tidak kosong (lempar Error jika kosong).
2. Ambil array JSON dari `apiUrl` menggunakan `fetch` dengan `AbortSignal.timeout(timeoutMs)` dan pastikan `res.ok`.
3. Filter data post:
   - Jika `userId !== null`, pertahankan hanya post dengan `post.userId === userId`.
   - Jika `keyword` tidak kosong, pertahankan hanya post yang `title` atau `body`-nya mengandung `keyword` (case-insensitive).
4. Map setiap post menjadi `{ id, userId, title, preview }` di mana `preview` adalah 40 karakter pertama dari `body`.
5. Simpan `{ exportedAt, totalFetched, totalExported, filters: { userId, keyword }, items }` ke `outputPath` memakai `node:fs/promises` (`writeFile`) lalu kembalikan object hasilnya.
