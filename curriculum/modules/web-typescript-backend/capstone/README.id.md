# Mini Capstone: Strict TypeScript CLI Exporter Migration

Migrasi CLI Exporter dari Modul 1 ke TypeScript strict tanpa `any`:
1. `tsconfig.json`: WAJIB mengatur `"strict": true` dan `"noUncheckedIndexedAccess": true`.
2. `types.ts`: Definisikan `Post`, `ExportedPost = Pick<Post, "id" | "userId" | "title"> & { preview: string }`, `ExportOptions`, dan generic `ApiResult<T>`. Dilarang memakai `any`.
3. `exporter.mjs`: Implementasikan `exportTypedPosts(options)` yang mengembalikan `{ ok: true, data: report }` saat sukses atau `{ ok: false, error: string }` saat jaringan/HTTP/validasi gagal (tanpa crash tak tertangani), serta menyimpan laporan JSON ke `outputPath`.
