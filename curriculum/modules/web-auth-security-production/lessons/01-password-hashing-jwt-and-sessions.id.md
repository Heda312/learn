# Password Hashing (bcrypt/argon2/scrypt), JWT & Session Cookie

## 1. Masalah di Dunia Nyata
Sebuah startup menyimpan password memakai `SHA-256(password)` (atau lebih parah, plaintext) dan menerbitkan JWT tanpa masa berlaku (`exp` kosong). Ketika backup database bocor, penyerang memecahkan 80% password dalam 10 menit memakai GPU—dan JWT yang tercuri tetap berlaku selamanya tanpa bisa dicabut.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Sidik Jari Satu Arah + Gelang Konser VIP):**
- **Salted Password Hashing (`argon2` / `bcrypt` / `scrypt`)**: Bayangkan mengubah password menjadi **sidik jari satu arah yang dicampur bumbu acak unik (salt)**. Meski dua pengguna memilih `"123456"`, salt acak mereka menghasilkan hash yang sama sekali berbeda—dan prosesnya sengaja dibuat lambat (~100 ms) agar penyerang tidak bisa menebak jutaan kali per detik!
- **JWT (Access + Refresh Token)**:
  - **Access Token (umur pendek, mis. 15 menit)** = **Gelang konser VIP** dengan stempel UV tak bisa dipalsukan (signature HMAC/RSA). Satpam (server API stateless) cukup mengecek stempelnya tanpa menelepon loket tiket!
  - **Refresh Token (umur panjang, disimpan di DB/cookie HttpOnly)** = **Struk tiket re-entry** untuk mencetak gelang baru saat yang 15 menit habis (dan bisa dicabut saat logout!).
- **Session Cookies**: Server menyimpan sesi di Redis/DB dan memberi browser cookie `HttpOnly; Secure; SameSite=Lax`—cocok untuk aplikasi web tradisional yang butuh pencabutan sesi instan.

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Auth API
    participant DB as Users & Refresh Store
    C->>API: POST /auth/login { email, password }
    API->>DB: Ambil user + salted passwordHash
    API->>API: Verifikasi via scrypt/bcrypt + timingSafeEqual
    API-->>C: 200 OK { accessToken (15m), refreshToken (7d) }
    C->>API: GET /tasks (Authorization: Bearer <accessToken>)
    API->>API: Verifikasi signature HMAC + exp secara lokal
    API-->>C: 200 OK (Hanya task milik user ini)
```

```step-through
{
  "title": "Anatomy of an HS256 JWT (Header.Payload.Signature)",
  "steps": [
    {
      "label": "1. Header (Base64URL)",
      "state": "{ alg: 'HS256', typ: 'JWT' } -> eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      "note": "Menyatakan algoritma—server WAJIB tetap memverifikasi alg === 'HS256' dan menolak 'none'."
    },
    {
      "label": "2. Payload (Base64URL, BUKAN terenkripsi!)",
      "state": "{ sub: 'u1', role: 'USER', exp: 1798369200 }",
      "note": "Bisa dibaca siapa saja! Simpan hanya klaim identitas non-rahasia (sub, role, exp)."
    },
    {
      "label": "3. Signature (HMAC-SHA256)",
      "state": "HMAC_SHA256(secret, headerB64 + '.' + payloadB64)",
      "note": "Jika penyerang mengubah role dari USER ke ADMIN, signature langsung tidak cocok dan ditolak 401."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan JWT Access + Refresh Token** untuk aplikasi mobile, SPA, dan arsitektur multi-service.
- **Gunakan Server-Side Session (Redis + HttpOnly Cookie)** jika Anda ingin logout instan di semua perangkat dengan mudah pada satu aplikasi web.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Menulis `JWT_SECRET = "secret123"` langsung di kode sumber**
Selalu muat secret acak >=32 byte dari `.env` dan hentikan startup jika kosong.

**Anti-Pattern 2: Mengembalikan `passwordHash` di `/auth/register` atau `/users/me`**
Selalu pilih field publik secara eksplisit (`id`, `email`, `role`).

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa password wajib di-hash dengan salt unik per pengguna memakai algoritma lambat seperti argon2/bcrypt/scrypt alih-alih SHA-256, dan mengapa JWT access token dibuat berumur pendek bersama refresh token.
