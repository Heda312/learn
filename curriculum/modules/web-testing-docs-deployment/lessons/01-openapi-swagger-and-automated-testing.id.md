# Dokumentasi OpenAPI / Swagger & Automated Testing (Unit vs Integration)

## 1. Masalah di Dunia Nyata
Anda merilis Task Manager API yang rapi, lalu 2 minggu kemudian mengganti nama satu field dari `done` menjadi `status`. Karena tidak ada automated test dan dokumentasi API hanyalah chat lama yang sudah usang, aplikasi mobile langsung error di tangan 5.000 pengguna!

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Buku Manual Resmi + Lab Uji Tabrak Mobil):**
- **OpenAPI 3.0 / Swagger (`/docs/openapi.json`)**: **Buku manual resmi** dalam format JSON/YAML yang bisa dibaca mesin. Swagger UI merendernya menjadi halaman interaktif tempat tim frontend langsung mencoba endpoint—bahkan bisa men-generate SDK TypeScript otomatis!
- **Piramida Automated Testing (Vitest / `node:test` — mirip `pytest` di Python!)**:
  1. **Unit Tests (Cepat, Banyak):** Menguji class `TaskService` & validator secara terisolasi (~1 ms per test). Selalu buat state baru di `beforeEach()` agar antar-test tidak saling mencemari.
  2. **Integration Tests (HTTP Nyata, Alur Kritis):** Menyalakan server HTTP asli di port sementara (`0`), mengirim `fetch()` nyata (`POST /auth/login` -> `POST /tasks` -> `GET /tasks`), lalu memeriksa status code, header, dan format error!

```mermaid
flowchart TB
    E2E["End-to-End Tests
(Paling Sedikit, Lambat)"]
    INT["Integration Tests
(HTTP Routes + Auth + DB)"]
    UNIT["Unit Tests (Vitest / node:test)
(Paling Banyak, Cepat, Service & Validator Murni)"]
    UNIT --> INT --> E2E
```

```step-through
{
  "title": "Anatomy of an OpenAPI 3.0 Document",
  "steps": [
    {
      "label": "1. Metadata (openapi & info)",
      "state": "{ openapi: '3.0.3', info: { title: 'Task Manager API', version: '1.0.0' } }",
      "note": "Menentukan versi OpenAPI dan versi rilis API Anda."
    },
    {
      "label": "2. Skema Keamanan (components.securitySchemes)",
      "state": "bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }",
      "note": "Mengaktifkan tombol gembok Authorize di Swagger UI untuk endpoint ber-JWT."
    },
    {
      "label": "3. Skema Reusable (components.schemas)",
      "state": "Task: { type: 'object', required: ['id','title'], properties: {...} }",
      "note": "Menghindari duplikasi definisi model request/response di setiap endpoint."
    },
    {
      "label": "4. Paths & Responses (paths)",
      "state": "'/tasks': { get: { responses: { '200': ... } }, post: { responses: { '201': ..., '422': ... } } }",
      "note": "Mendokumentasikan jalur sukses (200/201) SEKALIGUS kontrak error (401/403/422)."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Tulis unit test** untuk logika bisnis rumit, validator, dan edge case; **tulis integration test** untuk setiap endpoint kritis dan batas keamanan (auth, IDOR, 422).
- **JANGAN me-mock segalanya di integration test**—jika router, middleware, dan validasi ikut di-mock, test hanya membuktikan mock Anda bekerja!

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Berbagi state mutable antar test**
Selalu buat instance service/app baru di setiap test (`beforeEach`) agar test lulus dalam urutan apa pun.

**Anti-Pattern 2: Hanya mendokumentasikan `200 OK` di OpenAPI**
Tim frontend sama butuhnya terhadap skema `401`, `403`, `404`, dan `422` seperti `200`.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa unit test saja tidak cukup menjamin API bekerja di produksi, dan bagaimana memadukan unit test cepat, integration test HTTP, serta spesifikasi OpenAPI mencegah regresi kontrak.
