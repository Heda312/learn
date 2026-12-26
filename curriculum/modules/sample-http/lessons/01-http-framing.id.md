# HTTP/1.1 Framing di Atas TCP Byte Stream

## 1. Masalah di Dunia Nyata
Sebuah layanan API Node.js di balik reverse proxy secara intermiten mengembalikan `400 Bad Request` atau payload JSON yang terpotong saat konkurensi tinggi, padahal pengujian lokal menggunakan payload `curl` kecil selalu lolos. Akar masalahnya adalah parser proxy kustom yang menganggap setiap event `data` TCP sebagai satu HTTP request yang utuh.

## 2. Cara Kerja di Balik Layar
TCP menyediakan **byte stream** yang terurut, bukan batas pesan (*message boundaries*). Paket-paket jaringan bisa terpecah di beberapa operasi baca atau justru digabungkan ke dalam satu pembacaan saja (pipelining/keep-alive). HTTP/1.1 mendefinisikan aturan framing secara eksplisit:
- Bagian header berakhir pada kemunculan pertama urutan `\r\n\r\n`.
- Batas body request ditentukan oleh `Content-Length` (jumlah byte persis) atau `Transfer-Encoding: chunked`.

```mermaid
sequenceDiagram
    participant C as Client Socket
    participant S as Buffer Server
    C->>S: Chunk 1: "POST /echo HTTP/1.1\r\nContent-Len"
    Note over S: Belum ada \r\n\r\n — lanjut buffering
    C->>S: Chunk 2: "gth: 5\r\n\r\nhe"
    Note over S: Header lengkap; butuh 3 byte body lagi
    C->>S: Chunk 3: "llo"
    Note over S: 5/5 byte body diterima — dispatch request
```

```step-through
{
  "title": "Framing HTTP/1.1 POST Request yang Terfragmentasi",
  "steps": [
    {
      "label": "1. Sebagian Header Tiba",
      "state": "buffer = 'POST /echo HTTP/1.1\\r\\nContent-Len'",
      "note": "Delimiter \\r\\n\\r\\n belum ditemukan, sehingga parser menunggu byte berikutnya."
    },
    {
      "label": "2. Terminator Header + Sebagian Body",
      "state": "headersDone = true, contentLength = 5, bodyBytes = 2 ('he')",
      "note": "Blok header sudah selesai diparsing, tetapi body baru memiliki 2 dari 5 byte yang diharapkan."
    },
    {
      "label": "3. Sisa Byte Body Tiba",
      "state": "bodyBytes = 5 ('hello'), remainingInBuffer = 0",
      "note": "Request utuh siap diproses; byte tersisa di belakangnya tetap disimpan di buffer untuk request keep-alive berikutnya."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Parsing request penuh dengan buffer** terasa sederhana untuk payload JSON berukuran kecil, tetapi buffering tanpa batas membuka celah kehabisan memori (serangan Slowloris / banjir header). Selalu terapkan batas maksimum ukuran header dan body.
- Untuk unggahan multi-megabyte, lakukan streaming chunk body secara bertahap alih-alih menggabungkan seluruh payload ke dalam RAM.

## 4. Anti-Pattern di Produksi
1. **Menggunakan `string.length` alih-alih `Buffer.byteLength`:**
   ```js
   // Buruk: karakter UTF-8 multi-byte membuat hitungan byte kurang dan memotong body
   const headers = `Content-Length: ${body.length}\r\n\r\n`;

   // Baik: selalu hitung panjang byte UTF-8 mentah
   const headers = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n`;
   ```
2. **Membuang sisa byte setelah satu request pada koneksi keep-alive:**
   Selalu potong hanya byte yang sudah dikonsumsi (`headerEnd + 4 + contentLength`) dan pertahankan sisa byte dalam buffer untuk request berikutnya.

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa server HTTP yang membaca dari TCP socket tidak boleh mengasumsikan satu data chunk selalu berisi tepat satu HTTP request yang utuh.
