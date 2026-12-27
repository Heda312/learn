# Anatomi HTTP, Status Code & Desain RESTful Endpoint

## 1. Masalah di Dunia Nyata
Sebuah tim membuat API dengan endpoint `POST /doEverything` yang selalu mengembalikan `200 OK` bahkan saat data tidak ditemukan (`{ "ok": false, "msg": "err" }`). Frontend, dashboard monitoring, dan API gateway tidak bisa membedakan sukses dan gagal karena metrik selalu menunjukkan 100% `200 OK`!

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Mengirim Paket Pos):**
Setiap HTTP **Request** ibarat paket yang dikirim ke gudang (server):
- **Method (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`)** = Stiker instruksi di kotak ("Baca", "Buat", "Ganti Penuh", "Edit Sebagian", "Hapus").
- **URL Path (`/tasks/42`)** = Alamat rak spesifik (**Path Param** `42`).
- **Query String (`?status=done&limit=10`)** = Catatan filter di luar kotak (**Query Params**).
- **Headers (`Authorization`, `Content-Type`)** = Amplop metadata (kartu identitas & format isi).
- **Body (`{"title":"Belajar HTTP"}`)** = Barang di dalam kotak (hanya untuk `POST`/`PUT`/`PATCH`).

Server membalas dengan HTTP **Response**: **Status Code** (2xx sukses, 4xx salah klien, 5xx error server) + **Headers** + **JSON Body**.

```mermaid
sequenceDiagram
    participant C as Client (Postman / Frontend)
    participant S as REST Server
    C->>S: POST /tasks (Content-Type: application/json, Body: {"title":"Belajar HTTP"})
    S-->>C: 201 Created (Location: /tasks/1, Body: {"id":"1","title":"Belajar HTTP"})
    C->>S: GET /tasks?status=todo&limit=10
    S-->>C: 200 OK (Body: {"items":[...],"total":1})
    C->>S: DELETE /tasks/999
    S-->>C: 404 Not Found (Body: {"error":"Task not found"})
```

```step-through
{
  "title": "RESTful Method & Status Code Mapping",
  "steps": [
    {
      "label": "1. Baca Koleksi / Item (GET)",
      "state": "GET /notes?tag=work -> 200 OK (atau 404 Not Found di /notes/:id)",
      "note": "GET wajib aman dan read-only; jangan pernah membuat atau menghapus data lewat GET."
    },
    {
      "label": "2. Buat Resource Baru (POST)",
      "state": "POST /notes -> 201 Created + header Location (atau 400/422 jika body salah)",
      "note": "POST mengirim data baru di dalam JSON body."
    },
    {
      "label": "3. Update Parsial vs Penuh (PATCH vs PUT)",
      "state": "PATCH /notes/1 {title:'Baru'} -> 200 OK",
      "note": "PATCH hanya mengubah field yang dikirim; PUT mengganti seluruh object."
    },
    {
      "label": "4. Hapus Resource (DELETE)",
      "state": "DELETE /notes/1 -> 204 No Content (atau 404 jika tidak ada)",
      "note": "204 tidak memiliki body—jangan mengirim JSON bersama status 204."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **REST sangat ideal** untuk resource CRUD, API publik, dan backend web/mobile standar karena caching HTTP, status code, dan alat uji (Postman/Insomnia/Bruno) langsung bekerja alami.
- **Gunakan kata benda jamak di URL**, namun untuk perintah non-CRUD (mis. `POST /auth/logout` atau `POST /orders/:id/cancel`), sub-resource aksi lebih jelas daripada memaksakan kata benda aneh.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Mengembalikan `200 OK` saat error**
Alat monitoring membaca rasio 4xx/5xx; mengembalikan 200 menyembunyikan gangguan dan merusak pengecekan `res.ok` pada `fetch()`.

**Anti-Pattern 2: Menghapus data lewat `GET /tasks/delete?id=5`**
Crawler, prefetch browser, dan retry otomatis bebas memanggil URL `GET`—data pengguna bisa terhapus tanpa sengaja!

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa REST API sebaiknya memakai kata benda jamak bersama HTTP verb (POST /tasks) dan status code tepat (201, 404, 422) alih-alih mengembalikan 200 OK untuk semua error.
