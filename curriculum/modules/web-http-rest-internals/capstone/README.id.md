# Mini Capstone: Resilient REST API with Validation, Idempotency & Timeout Guards

Gabungkan keamanan framing/body, semantik REST RFC 9110, deduplikasi `Idempotency-Key`, validasi batas, dan penanganan timeout upstream ke dalam satu layanan Node.js siap produksi (`server.mjs`).

## Kriteria Penerimaan (`server.mjs`)
Ekspor `createGatewayServer({ paymentUrl, timeoutMs = 800, maxBodyBytes = 8192 })` yang mengembalikan sebuah `http.Server`:
1. **`GET /health`**: Mengembalikan `200 OK` `{ "status": "ok" }`.
2. **`POST /charges`**:
   - Mewajibkan `Content-Type: application/json` (`415` jika tidak sesuai) dan menolak body yang melebihi `maxBodyBytes` (`413`).
   - Menolak JSON yang rusak (`400`) dan memvalidasi skema (`422` dengan `{ error, errors }`): `orderId` berupa string tidak kosong, `amountCents` berupa integer positif berhingga, `currency` berupa string 3 huruf kapital, serta tidak mengandung own key `__proto__`/`constructor`/`prototype`.
   - Menerapkan header `Idempotency-Key`:
     - Key yang sama + payload kanonis yang sama memutar ulang respons `201` tersimpan (dengan `chargeId` asli dan `Location: /charges/<chargeId>`) TANPA memanggil `paymentUrl` untuk kedua kalinya.
     - Key yang sama + payload berbeda langsung mengembalikan `409 Conflict`.
   - Memanggil `paymentUrl` melalui `POST` dengan `AbortSignal.timeout(timeoutMs)`:
     - Timeout/abort -> `504 Gateway Timeout` (JSON tersanitasi, tidak pernah menyimpan percobaan gagal ke cache sebagai hasil idempotency selesai).
     - Upstream `5xx` atau JSON tidak valid -> `502 Bad Gateway` (JSON tersanitasi, tanpa kebocoran stack trace/upstream).
     - Sukses -> `201 Created`, `Location: /charges/<chargeId>`, `Content-Length` UTF-8 yang akurat.
3. **`GET /charges/:id`**: Mengembalikan `200 OK` dengan JSON charge yang tersimpan, atau `404 Not Found`.
4. **Method yang tidak didukung pada `/charges` atau `/charges/:id`**: Kembalikan `405 Method Not Allowed` dengan header `Allow` yang akurat.
