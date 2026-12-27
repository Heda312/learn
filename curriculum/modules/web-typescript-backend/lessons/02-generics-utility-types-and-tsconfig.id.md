# Generics, Utility Types, Type Narrowing & tsconfig.json Strict

## 1. Masalah di Dunia Nyata
Tanpa Generics, kode backend cepat dipenuhi duplikasi: `UserApiResponse`, `TaskApiResponse`, `OrderApiResponse`, ditambah `CreateTaskInput`, `UpdateTaskInput`, dan `PublicTaskDto`. Begitu satu kolom berubah, separuh interface duplikat tersebut menjadi tidak sinkron.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Kontainer Kargo Standar `<T>`):**
**Generic** (`ApiResponse<T>`, `Repository<T>`) ibarat kontainer kargo kapal laut: ukuran, kunci, dan pengaitnya selalu sama (`status`, `data`, `timestamp`), sedangkan `<T>` hanyalah label isi muatannya (`User`, `Task`, atau `Product`). Anda cukup membuat satu class/fungsi untuk semua jenis muatan!

**Utility Types (Alat Modifikasi Tipe Bawaan):**
- `Partial<Task>` -> semua field jadi opsional (pas untuk `PATCH /tasks/:id`).
- `Pick<User, 'id' | 'name'>` -> ambil hanya key tertentu.
- `Omit<User, 'passwordHash'>` -> buang key sensitif untuk respons API publik.
- `Record<string, number>` -> dictionary bertipe ketat (seperti `dict[str, int]` di Python).

**`tsconfig.json` Strict & Menjalankan TS:**
Selalu aktifkan `"strict": true` (dan `"noUncheckedIndexedAccess": true` agar akses indeks array selalu aman). Di backend Node.js modern, jalankan TS langsung dengan **`tsx`** (`npx tsx src/index.ts`) dan cek tipe lewat `tsc --noEmit`.

```mermaid
flowchart LR
    U["interface User
{ id, email, passwordHash, role }"] --> P["Omit<User, 'passwordHash'>
PublicUser DTO"]
    U --> U2["Partial<Omit<User, 'id'>>
UpdateUserInput"]
    P --> G["ApiResponse<PublicUser>
{ ok: true, data: PublicUser }"]
```

```step-through
{
  "title": "Type Narrowing on a Discriminated Union",
  "steps": [
    {
      "label": "1. Definisikan Result<T, E>",
      "state": "type Result<T, E> = { ok: true; data: T } | { ok: false; error: E }",
      "note": "Field literal `ok` berfungsi sebagai pembeda (discriminant)."
    },
    {
      "label": "2. Percabangan pada Discriminant",
      "state": "if (!res.ok) { return console.error(res.error); }",
      "note": "Di dalam blok `if` ini, TypeScript tahu pasti `res` punya `.error` dan bukan `.data`."
    },
    {
      "label": "3. Fallthrough yang Aman",
      "state": "return res.data;",
      "note": "Setelah early return, TypeScript otomatis menyempitkan (narrow) `res` ke `{ ok: true; data: T }`."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan Generics** ketika 2+ fungsi atau class berbagi logika yang sama untuk tipe data berbeda (repository OOP, wrapper pagination, HTTP fetcher).
- **JANGAN menulis conditional type berlapis yang terlalu rumit** sampai tim sulit membacanya—utamakan interface jelas dan Utility Types standar (`Partial`, `Pick`, `Omit`, `Record`).

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Membiarkan `"strict": false` di `tsconfig.json`**
Tanpa `strict: true`, `null` dan `undefined` bebas masuk ke variabel `string`, menghilangkan manfaat utama TypeScript.

**Anti-Pattern 2: Copy-paste interface DTO daripada memakai `Omit`/`Partial`**
Interface yang disalin manual diam-diam melenceng saat skema database berubah.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat bagaimana Generics (<T>) dan Utility Types seperti Pick/Omit/Partial menghilangkan duplikasi definisi DTO sambil tetap menjaga keamanan strict: true.
