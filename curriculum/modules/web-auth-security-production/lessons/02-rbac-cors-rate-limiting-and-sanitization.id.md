# RBAC, Anti-IDOR Ownership, CORS, Rate Limiting & Sanitasi Input

## 1. Masalah di Dunia Nyata
API Anda kini sudah mewajibkan JWT valid—mantap! Namun User A tinggal mengganti `/tasks/12` menjadi `/tasks/13` dan langsung bisa membaca/menghapus task rahasia milik User B! Sementara itu, bot menembak `POST /auth/login` 10.000 kali per menit karena tidak ada rate limit.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Kartu Akses Gedung Kantor + Pintu Putar Stadion):**
- **Autentikasi (`401`)**: Membuktikan Anda karyawan gedung di lobi depan (JWT valid).
- **Otorisasi / RBAC (`403`)**: Mengecek apakah kartu Anda boleh membuka **Ruang Server (`ADMIN`)** atau hanya **Lantai Umum (`USER`)**.
- **Cek Kepemilikan (Anti-IDOR, `403`)**: Memastikan Anda hanya membuka **laci meja Anda sendiri** (`task.userId === req.user.id || req.user.role === 'ADMIN'`).
- **CORS Allowlist**: Aturan browser untuk menentukan domain frontend resmi (`https://myapp.com`) yang boleh membaca respons API. Jangan pernah memantulkan sembarang header `Origin`!
- **Rate Limiting (`429 Too Many Requests`)**: Pintu putar stadion yang membatasi mis. 60 request/menit per IP (dan lebih ketat 5/menit di `/auth/login`).
- **Sanitasi Input**: Membersihkan/escape tag `<script>` dan memasang `X-Content-Type-Options: nosniff` untuk meredam XSS.

```mermaid
flowchart LR
    Req["Request"] --> RL{"Rate Limiter
Masih ada kuota?"}
    RL -- Tidak --> R429["429 Too Many Requests
+ Retry-After"]
    RL -- Ya --> Auth{"JWT Valid?"}
    Auth -- Tidak --> R401["401 Unauthorized"]
    Auth -- Ya --> Own{"Pemilik ATAU ADMIN?"}
    Own -- Tidak --> R403["403 Forbidden (Anti-IDOR)"]
    Own -- Ya --> OK["200 / 204 Diizinkan"]
```

```step-through
{
  "title": "Defense-in-Depth Security Gate Order",
  "steps": [
    {
      "label": "1. CORS & Rate Limiter di Depan",
      "state": "Cek Origin terhadap allowlist; kurangi kuota token bucket IP",
      "note": "Memblokir bot brute-force sebelum menghabiskan CPU untuk kriptografi/DB."
    },
    {
      "label": "2. Autentikasi (401)",
      "state": "Verifikasi Bearer JWT -> tempelkan req.user = { id, role }",
      "note": "Memastikan identitas pengirim."
    },
    {
      "label": "3. Otorisasi RBAC + Kepemilikan Resource (403)",
      "state": "if (task.userId !== req.user.id && req.user.role !== 'ADMIN') return 403",
      "note": "Menutup celah IDOR (Insecure Direct Object Reference)—kerentanan API #1 di OWASP!"
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Rate limiter in-memory** cocok untuk server single-instance; pindahkan ke **Redis** saat menjalankan banyak replika Docker di belakang load balancer.
- **Jaga CORS tetap ketat** lewat variabel `.env` `ALLOWED_ORIGINS`—jangan pakai `*` pada endpoint terautentikasi.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Mengecek `req.user` ada, tetapi lupa mengecek `task.userId === req.user.id`**
Inilah celah IDOR klasik yang menjadi penyebab utama kebocoran data pengguna di banyak aplikasi nyata.

**Anti-Pattern 2: Memantulkan `req.headers.origin` langsung ke `Access-Control-Allow-Origin`**
Itu sama saja mematikan CORS untuk semua situs berbahaya di internet!

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat perbedaan antara Autentikasi (401) dan Otorisasi/cek IDOR (403), serta mengapa mengatur Access-Control-Allow-Origin: * bersama credentials berbahaya.
