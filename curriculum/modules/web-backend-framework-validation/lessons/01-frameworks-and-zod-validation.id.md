# Express, Fastify, Hono, NestJS & Validasi Skema Zod

## 1. Masalah di Dunia Nyata
Menulis routing `node:http` manual bagus untuk belajar dasar, tetapi di aplikasi dengan 40 endpoint Anda akan tenggelam dalam boilerplate: regex URL manual, pengecekan `if (typeof ...)` berulang, dan format error yang tidak seragam. Sementara itu, penyerang mengirim `{ "title": "Hai", "isAdmin": true }` dan handler Anda polos menyimpannya!

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Satpam Pintu Depan dengan Checklist Resmi):**
**Backend Framework** (Express, Fastify, Hono) menyediakan gedung, jalur routing, dan ban berjalan middleware secara siap pakai. **Zod** adalah satpam pintu depan yang memegang checklist ketat:
1. Memeriksa setiap field wajib dan tipenya (`z.string().min(3)`, `z.enum(['todo','done'])`).
2. Mengonversi (**coerce**) query string (`?limit=10` -> angka `10`).
3. **Membuang (strip)** field asing yang tidak diundang (`isAdmin: true` langsung masuk tempat sampah!).
4. Di TypeScript, `z.infer<typeof CreateTaskSchema>` otomatis menghasilkan tipe TS—cukup satu sumber kebenaran!

**Memilih Framework (dan Jembatan dari Python):**
- **Express.js** (mirip Flask): minimalis, ekosistem raksasa, mudah dipelajari.
- **Fastify / Hono** (mirip FastAPI): modern, sangat cepat, dukungan TypeScript & skema kelas satu.
- **NestJS (Enterprise, Opsional)**: arsitektur OOP terstruktur dengan `@Controller()`, `@Injectable()`, Modules, Dependency Injection, dan `@UseGuards()`—sangat akrab untuk Anda yang sudah paham OOP!

```mermaid
flowchart LR
    Req["HTTP Body / Query
(String & JSON Tak Tepercaya)"] --> Zod["Skema Zod
.safeParse()"]
    Zod -- "Tidak Valid" --> Err["422 JSON Error
{ code: 'VALIDATION_ERROR', details }"]
    Zod -- "Valid + Dibersihkan" --> DTO["DTO Bersih & Bertipe
Aman Masuk ke Service"]
```

```step-through
{
  "title": "Zod Boundary Validation & Unknown-Key Stripping",
  "steps": [
    {
      "label": "1. Definisikan Skema Sekali",
      "state": "CreateTask = z.object({ title: z.string().min(3), priority: z.enum(['low','high']) })",
      "note": "Validasi runtime dan tipe TS statis berasal dari satu skema yang sama."
    },
    {
      "label": "2. Parse Input Tak Tepercaya",
      "state": "input = { title: 'Fix bug', priority: 'high', role: 'ADMIN' }",
      "note": "Penyerang mencoba Mass Assignment dengan menyelipkan `role: 'ADMIN'`."
    },
    {
      "label": "3. Keluarkan DTO Bersih",
      "state": "result = { success: true, data: { title: 'Fix bug', priority: 'high' } }",
      "note": "`role` otomatis dibuang; lapisan Service hanya menerima field resmi."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Validasi SEMUA batas eksternal** (request body, query params, path params, `.env`, webhook pihak ketiga).
- **JANGAN validasi ulang** object yang sama 4 kali di fungsi internal—validasi sekali di pintu masuk, lalu percayakan pada TypeScript di dalam.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: `Boolean(req.query.done)`**
`'false'` adalah string tidak kosong sehingga `Boolean('false') === true`! Selalu validasi `'true' | 'false'` secara eksplisit.

**Anti-Pattern 2: Langsung meneruskan `req.body` mentah ke database**
```javascript
// BURUK: penyerang bisa menyelipkan { role: 'ADMIN' }!
repo.update(id, req.body);

// BAIK: teruskan hanya data hasil validasi skema
const parsed = updateSchema.safeParse(req.body);
if (!parsed.success) throw new ValidationError(parsed.error);
repo.update(id, parsed.data);
```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa validasi skema (seperti Zod) di batas API tetap wajib meski proyek memakai TypeScript strict, dan bagaimana membuang field tak dikenal melindungi service Anda.
