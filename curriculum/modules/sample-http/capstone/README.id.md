# Mini Capstone: Server HTTP Health & Echo yang Aman dari Masalah Framing

Bangun server HTTP/1.1 minimal langsung di atas layer TCP socket `node:net` milik Node.js (tanpa `node:http` atau Express) yang memenuhi kriteria berikut:
1. Melakukan buffering chunk TCP yang terfragmentasi hingga `\r\n\r\n` dan jumlah byte UTF-8 `Content-Length` yang persis telah tiba.
2. Merespons `GET /health` dengan `200 OK` dan body JSON `{"status":"ok"}` menggunakan `Buffer.byteLength` yang akurat.
3. Merespons `POST /echo` dengan mengembalikan ulang body request UTF-8 secara persis.
4. Menerapkan batas `MAX_HEADER_BYTES` (8192 byte) dan mengembalikan `413 Content Too Large` ketika `Content-Length` melebihi `65536`.
