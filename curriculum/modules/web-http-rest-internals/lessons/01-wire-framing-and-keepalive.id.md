# TCP Byte Stream, HTTP/1.1 Framing & Pipeline Keep-Alive

## 1. Masalah di Dunia Nyata
Sebuah layanan checkout internal lolos di setiap unit test dan smoke check `curl` lokal, tetapi gagal secara intermiten di produksi setiap kali klien mobile mengirim payload lebih besar dari 16 KB atau memakai ulang koneksi keep-alive melalui edge proxy. Log dipenuhi `SyntaxError: Unexpected end of JSON input` dan klien menggantung menunggu respons yang tidak pernah datang. Akar masalahnya adalah menganggap setiap event `data` TCP sebagai satu HTTP request utuh dan membuang sisa byte di belakang pesan pertama.

## 2. Cara Kerja di Balik Layar
TCP menyediakan **byte stream terurut** tanpa konsep batas pesan HTTP sama sekali. Kernel dan router perantara dapat memecah satu HTTP request menjadi lima paket TCP atau menggabungkan dua HTTP request keep-alive ke dalam satu buffer `data`.

HTTP/1.1 merekonstruksi batas pesan secara deterministik melalui dua sinyal framing:
1. **Terminator header:** `\r\n\r\n` (CRLFCRLF) menandai batas byte yang persis antara bagian header dan body.
2. **Panjang body:** `Content-Length` menentukan jumlah persis **octet (byte) UTF-8 mentah** pada body, atau `Transfer-Encoding: chunked` membingkai chunk dengan awalan panjang masing-masing.

```mermaid
sequenceDiagram
    participant C as Client Socket
    participant B as Buffer Per-Socket
    participant R as Router Dispatch
    C->>B: Chunk 1: "POST /orders HTTP/1.1\r\nContent-Len"
    Note over B: Belum ada \r\n\r\n — cek MAX_HEADER_BYTES lalu tunggu
    C->>B: Chunk 2: "gth: 12\r\n\r\n{\"a\":1,\"b\":"
    Note over B: Header diparsing; 11 dari 12 byte body diterima
    C->>B: Chunk 3: "}GET /health HTTP/1.1\r\n\r\n"
    B->>R: Dispatch Request 1 (tepat 12 byte body)
    Note over B: Slice byte terpakai; simpan "GET /health..."
    B->>R: Dispatch Request 2 dari sisa buffer
```

```step-through
{
  "title": "Keep-Alive Framing di Tengah Chunk TCP yang Terfragmentasi & Tergabung",
  "steps": [
    {
      "label": "1. Chunk Header Terfragmentasi",
      "state": "buf = 'POST /orders HTTP/1.1\\r\\nContent-Len' (34 byte), headerEnd = -1",
      "note": "Delimiter CRLFCRLF belum muncul. Periksa buf.length <= MAX_HEADER_BYTES (8192) untuk mencegah banjir memori Slowloris, lalu tunggu chunk berikutnya."
    },
    {
      "label": "2. Header Lengkap, Body Parsial",
      "state": "headerEnd = 46, contentLength = 12, bodyBytesAvailable = 11",
      "note": "Nama header dinormalisasi ke huruf kecil dan dipecah hanya pada ':' pertama. Karena 11 < 12, jangan panggil JSON.parse dulu."
    },
    {
      "label": "3. Sisa Body Tergabung dengan Request Kedua",
      "state": "buf berisi sisa 1 byte ('}') + 25 byte 'GET /health HTTP/1.1\\r\\n\\r\\n'",
      "note": "Konsumsi tepat headerEnd + 4 + 12 byte untuk Request 1, lalu ubah buf = buf.subarray(consumed) dan langsung lanjutkan loop untuk memarsing Request 2."
    },
    {
      "label": "4. Framing Respons UTF-8 yang Persis",
      "state": "body = '{\"city\":\"Zürich\"}', body.length = 17, Buffer.byteLength(body, 'utf8') = 18",
      "note": "Tulis Content-Length: 18 (dalam byte, bukan unit kode UTF-16) agar klien mengetahui batas byte yang persis pada koneksi persisten."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Parsing request penuh dalam memori (buffered)** ideal untuk REST API JSON dengan batas body ketat (misalnya 64 KB–1 MB), karena menjaga validasi dan verifikasi tanda tangan (*signature*) tetap sederhana.
- **JANGAN buffer seluruh body di RAM** untuk unggahan file biner besar atau streaming video; alirkan chunk masuk langsung ke object storage atau disk dengan mekanisme backpressure.
- **Penggunaan ulang keep-alive** menghindari latensi handshake TCP/TLS berulang (~1–3 RTT), tetapi koneksi idle tetap mengonsumsi file descriptor dan memori—selalu pasangkan keep-alive dengan idle socket timeout serta batas header/body yang ketat.

## 4. Anti-Pattern di Produksi
1. **Menggunakan `string.length` JavaScript untuk `Content-Length`:**
   ```js
   // Buruk: karakter UTF-8 multi-byte membuat hitungan byte kurang dan merusak stream keep-alive
   const headers = `Content-Length: ${body.length}\r\n\r\n`;

   // Baik: selalu hitung octet UTF-8 mentah
   const headers = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n`;
   ```
2. **Memecah baris header dengan `line.split(":")`:**
   ```js
   // Buruk: membuang ':3000' dari 'Host: api.internal:3000' dan merusak timestamp Date
   const [key, val] = line.split(":");

   // Baik: pecah hanya pada titik dua pertama dan normalisasi nama header ke huruf kecil
   const sep = line.indexOf(":");
   const key = line.slice(0, sep).trim().toLowerCase();
   const val = line.slice(sep + 1).trim();
   ```
3. **Mereset buffer socket dengan `buf = Buffer.alloc(0)` setelah satu request:**
   ```js
   // Buruk: membuang byte yang sudah tergabung milik request keep-alive berikutnya
   buf = Buffer.alloc(0);

   // Baik: potong hanya byte yang sudah dikonsumsi dan terus loop selama masih ada frame lengkap
   buf = buf.subarray(headerEnd + 4 + contentLength);
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa pembacaan dari TCP socket dalam satu event 'data' tidak bisa dianggap sebagai satu HTTP request, dan bagaimana server keep-alive mengetahui secara persis di mana satu request berakhir dan request berikutnya dimulai.
