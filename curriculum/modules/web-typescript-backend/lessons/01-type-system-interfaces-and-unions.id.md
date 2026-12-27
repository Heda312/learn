# Dasar Sistem Tipe, Interface, Union & Menghindari any

## 1. Masalah di Dunia Nyata
Di JavaScript polos, mengganti nama `user.fullName` menjadi `user.name` di satu file membuat 12 file lainnya diam-diam membaca `undefined`. Bug baru ketahuan jam 2 pagi saat pelanggan gagal checkout dengan error `Cannot read properties of undefined (reading 'trim')`.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Formulir Resmi vs Kertas Buram):**
JavaScript polos ibarat menerima catatan di kertas buram—Anda baru sadar nomor teleponnya kurang saat mau menelepon. **TypeScript** ibarat memberi setiap divisi formulir resmi (`interface` / `type`) yang diperiksa oleh petugas teliti (`tsc`) *sebelum* program dijalankan.

**Jembatan dari Python & OOP:**
- Jika Anda pernah memakai `typing`, `dataclass`, atau `Protocol` di Python, TypeScript akan terasa sangat natural—bedanya TypeScript memakai **structural typing** (kalau bentuk field-nya cocok, otomatis diterima!).
- `string`, `number`, `boolean` -> tipe primitif.
- `string[]` -> setara `list[str]` di Python.
- `[string, number]` -> Tuple (panjang dan tipe per posisi terkunci).
- `type Status = "todo" | "in_progress" | "done"` -> Literal Union (sering lebih ringkas daripada `enum`).
- `unknown` vs `any`: `any` mematikan CCTV keamanan sepenuhnya. `unknown` berkata: "Saya belum tahu isinya apa—paksa saya mengecek dulu sebelum dipakai!"

```mermaid
flowchart TD
    A["Input JSON Eksternal
(tipe: unknown)"] --> B{"Cek Runtime:
typeof & field valid?"}
    B -- Tidak --> C["Kembalikan Error Terstruktur
(400 / 422)"]
    B -- Ya --> D["Ter-narrow ke Interface User
(Aman & autocomplete lengkap)"]
```

```step-through
{
  "title": "Compile-Time Check vs. Runtime Erasure",
  "steps": [
    {
      "label": "1. Penulisan Kode (.ts)",
      "state": "interface Task { id: string; title: string; due?: string }",
      "note": "Tanda opsional `?` memaksa Anda mengecek `task.due` dulu sebelum memanggil method string."
    },
    {
      "label": "2. Komposisi Union & Intersection",
      "state": "type Role = 'admin' | 'user'; type AuthUser = User & { role: Role }",
      "note": "Union (`|`) membatasi pilihan nilai; Intersection (`&`) menggabungkan dua kontrak sekaligus."
    },
    {
      "label": "3. Pemeriksaan Tipe (tsc --noEmit)",
      "state": "Menangkap salah ketik, tipe argumen keliru, dan celah null sebelum deploy.",
      "note": "Nol beban runtime—semua pengecekan selesai saat development/CI."
    },
    {
      "label": "4. Eksekusi Runtime (tsx / Node.js)",
      "state": "Semua anotasi tipe dihapus menjadi JavaScript murni.",
      "note": "Karena tipe hilang saat runtime, data dari luar (HTTP/JSON/.env) tetap wajib divalidasi saat runtime!"
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan Literal Union (`'admin' | 'user'`)** daripada `enum` untuk sebagian besar DTO backend—hasil JSON-nya bersih tanpa kode JS tambahan.
- **Hindari `as SomeType`** pada respons API eksternal; itu hanya menipu compiler tanpa mengecek data aslinya.
- **Hindari `any`** meskipun "sementara"—satu `any` akan menulari semua fungsi yang menyentuhnya.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Membungkam error dengan `any`**
```typescript
// BURUK: lolos compile, tapi crash saat runtime jika body.title tidak ada
function formatTitle(body: any) {
  return body.title.toUpperCase();
}

// BAIK: terima unknown lalu lakukan narrowing dengan aman
function formatTitle(body: unknown): string {
  if (typeof body !== "object" || body === null || typeof (body as Record<string, unknown>).title !== "string") {
    throw new Error("Invalid title");
  }
  return (body as { title: string }).title.toUpperCase();
}
```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa memakai 'unknown' alih-alih 'any' untuk payload JSON masuk mencegah crash saat runtime di API backend, dan kapan union type lebih baik daripada boolean.
