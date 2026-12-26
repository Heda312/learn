# Semantik REST, Validasi Batas, Idempotency & Anggaran Timeout

## 1. Masalah di Dunia Nyata
Saat terjadi lonjakan latensi singkat pada payment processor downstream, sebuah API checkout e-commerce membiarkan panggilan HTTP keluar menunggu tanpa batas timeout. Worker pun menumpuk, klien mengalami timeout setelah 30 detik lalu melakukan retry `POST /orders`, dan pelanggan akhirnya tertagih dua kali karena API tidak menerapkan `Idempotency-Key` maupun mengembalikan status code `4xx` vs `5xx` yang terstruktur. Lebih buruk lagi, kegagalan validasi yang tidak ditangani mengembalikan `200 OK` atau membuat Node.js crash dengan `ERR_HTTP_HEADERS_SENT`.

## 2. Cara Kerja di Balik Layar
Handler REST produksi adalah sebuah **kontrak batas berlapis** (*layered boundary contract*), bukan sekadar pembungkus tipis di depan database:

1. **Penjaga Transport & Framing:** Wajibkan `Content-Type: application/json` (`415 Unsupported Media Type`), batas maksimum ukuran body dalam byte (`413 Content Too Large`), dan sintaks JSON yang valid (`400 Bad Request`).
2. **Validasi Batas Domain:** Validasi tipe data, rentang nilai, state enum yang diizinkan, serta tolak key berbahaya penyebab prototype pollution (`__proto__`, `constructor`) sebelum menyentuh logika bisnis (`422 Unprocessable Entity` dengan detail error per field).
3. **Semantik Method & State:** Kembalikan `405 Method Not Allowed` beserta header `Allow` jika path ada untuk method lain; kembalikan `201 Created` + `Location` untuk resource baru; kembalikan `204 No Content` dengan nol byte body; kembalikan `409 Conflict` untuk transisi state ilegal atau payload idempotency yang tidak cocok.
4. **Penyimpanan Idempotency:** Untuk mutasi non-idempoten (`POST`), simpan `(idempotencyKey -> payloadHash, statusCode, responseBody)`. Retry yang identik memutar ulang respons tersimpan tanpa mengeksekusi efek samping dua kali; penggunaan ulang key yang sama dengan hash payload berbeda langsung gagal cepat dengan `409 Conflict`.
5. **Anggaran Timeout Upstream Eksplisit:** Setiap `fetch()` keluar wajib memakai `AbortSignal.timeout(timeoutMs)`. Upstream yang ter-abort/timeout dipetakan ke `504 Gateway Timeout`; upstream `5xx` atau payload rusak dipetakan ke `502 Bad Gateway` dengan pesan error yang sudah disanitasi.

```mermaid
flowchart TD
    Req["HTTP Request Masuk"] --> CT{"Content-Type JSON?"}
    CT -- Tidak --> E415["415 Unsupported Media Type"]
    CT -- Ya --> Parse{"JSON Valid & <= Batas?"}
    Parse -- Terlalu Besar --> E413["413 Content Too Large"]
    Parse -- Error Sintaks --> E400["400 Bad Request"]
    Parse -- Valid --> Schema{"Skema Domain Valid?"}
    Schema -- Tidak Valid --> E422["422 Unprocessable Entity"]
    Schema -- Valid --> Idem{"Idempotency-Key Pernah Ada?"}
    Idem -- Hash Sama --> Replay["Replay Respons 201 Tersimpan"]
    Idem -- Hash Berbeda --> E409["409 Conflict"]
    Idem -- Key Baru --> Upstream["Fetch Upstream dengan AbortSignal.timeout"]
    Upstream -- Timeout --> E504["504 Gateway Timeout"]
    Upstream -- 5xx / Body Rusak --> E502["502 Bad Gateway"]
    Upstream -- OK --> OK201["201 Created + Location"]
```

```step-through
{
  "title": "Menangani Retry POST /orders Setelah Koneksi Terputus di Tengah Jalan",
  "steps": [
    {
      "label": "1. Request Pertama Dieksekusi",
      "state": "Idempotency-Key: ord-882, payloadHash: sha256(body), status: executing",
      "note": "Request lolos penjaga 415/413/400/422, memesan inventori dalam batas timeoutMs, membuat order #101, dan menyimpan cache { payloadHash, status: 201, body }."
    },
    {
      "label": "2. Respons Hilang di Jaringan",
      "state": "Server sudah commit order #101; Socket klien ter-reset sebelum menerima 201",
      "note": "Klien tidak tahu apakah server sudah memproses order atau gagal sebelum eksekusi, sehingga kebijakan retry mengirim ulang request yang persis sama."
    },
    {
      "label": "3. Retry Identik Mengenai Cache",
      "state": "Key 'ord-882' ditemukan, incomingHash === cached.payloadHash",
      "note": "Server melewati pembuatan order duplikat dan memutar ulang respons 201 dari cache secara persis beserta Location: /orders/101."
    },
    {
      "label": "4. Penggunaan Ulang yang Konflik Ditolak",
      "state": "Key 'ord-882' dikirim lagi dengan qty=99 (incomingHash !== cached.payloadHash)",
      "note": "Server menolak mengembalikan data lama secara diam-diam atau menimpa order; server langsung mengembalikan 409 Conflict."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Idempotency key** menambah sedikit biaya penyimpanan dan pembersihan TTL (misalnya 24 jam di SQLite/database) serta membutuhkan hashing payload kanonis; lewati mekanisme ini untuk operasi baca yang secara alami idempoten (`GET`) atau penggantian penuh tanpa syarat (`PUT`), di mana semantik HTTP sudah memungkinkan retry yang aman.
- **Anggaran timeout upstream yang ketat** (misalnya 1–3 detik) melindungi event loop dan connection pool Anda dari kegagalan berantai (*cascading failure*), tetapi memasangnya lebih pendek dari latensi p99 upstream justru memicu badai `504` palsu dan amplifikasi retry.

## 4. Anti-Pattern di Produksi
1. **Lupa `return` setelah menulis respons error (crash `ERR_HTTP_HEADERS_SENT`):**
   ```js
   // Buruk: eksekusi terus berjalan ke bawah dan mencoba writeHead(201) kedua kalinya
   if (!authorized) {
     res.writeHead(401, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: "Unauthorized" }));
   }
   res.writeHead(201); // Crash dengan ERR_HTTP_HEADERS_SENT!

   // Baik: selalu return segera saat mengakhiri respons
   if (!authorized) {
     res.writeHead(401, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: "Unauthorized" }));
     return;
   }
   ```
2. **Membocorkan stack trace mentah dari upstream atau database ke pemanggil:**
   ```js
   // Buruk: mengekspos hostname internal, path file, dan detail SQL
   catch (err) {
     res.writeHead(500).end(JSON.stringify({ error: err.stack }));
   }

   // Baik: bedakan timeout (504) vs kegagalan upstream (502) dan catat detail hanya di log server
   catch (err) {
     const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
     res.writeHead(isTimeout ? 504 : 502, { "Content-Type": "application/json" });
     res.end(JSON.stringify({ error: isTimeout ? "Upstream timeout" : "Upstream unavailable" }));
   }
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa melakukan retry pada HTTP POST yang timeout tanpa idempotency key dapat merusak state produksi meskipun klien hanya melihat error jaringan, dan apa perbedaan antara validasi di batas API dengan error database.
