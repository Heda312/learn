# Sintaks ES6+ & Pipeline Data Immutable

## 1. Masalah di Dunia Nyata
Seorang backend engineer pemula membuat fungsi helper untuk mengurutkan daftar produk yang di-cache di memori dan memberi diskon member langsung di tempat (`product.price *= 0.9`). Di tes lokal semuanya tampak normal, tetapi di produksi semua pengguna non-member tiba-tiba mendapat harga diskon—dan setiap request baru memotong harga 10% lagi sampai harga produk jadi Rp0!

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Fotokopi vs Dokumen Asli):**
Bayangkan sebuah `object` atau `array` di memori seperti dokumen kontrak asli di lemari bersama. Di JavaScript (persis seperti `list` dan `dict` di Python!), menulis `const copy = original` **bukan** memfotokopi dokumennya—Anda hanya memegang alamat ke kertas yang sama persis. Jika Anda mencoretnya, semua orang ikut melihat coretannya. Memakai **spread** (`{ ...obj }`, `[...arr]`) dan method **immutable** (`map`, `filter`, `reduce`, `find`) artinya Anda memfotokopi dulu ke kertas baru sebelum mengedit.

**Jembatan dari Python & OOP:**
| Konsep | Python | Modern JavaScript (ES6+) |
| :--- | :--- | :--- |
| Binding tetap | Konvensi (`UPPER_CASE`) | `const` (default; pakai `let` hanya jika variabel di-reassign) |
| Fungsi ringkas | `lambda x: x * 2` | `(x) => x * 2` (Arrow function) |
| Format string | `f"Halo {nama}"` | `` `Halo ${nama}` `` (Template literal) |
| Unpacking | `a, *sisa = items` | `const [a, ...sisa] = items` / `const { id, ...meta } = user` |
| List comprehension | `[u['name'] for u in users if u['active']]` | `users.filter(u => u.active).map(u => u.name)` |

```mermaid
flowchart LR
    A["Array JSON Mentah
(tidak diubah)"] --> B["filter()
Pilih order yang paid"]
    B --> C["map()
Bentuk ulang DTO pakai destructuring & spread"]
    C --> D["reduce()
Hitung total per kategori"]
    D --> E["Laporan Immutable Bersih"]
```

```step-through
{
  "title": "Immutable ES6+ Pipeline Step-by-Step",
  "steps": [
    {
      "label": "1. Destructure & Spread Aman",
      "state": "const { price, ...rest } = item; const next = { ...rest, price: price * 0.9 }",
      "note": "Membuat object baru sehingga item asli di dalam cache memori tidak pernah berubah."
    },
    {
      "label": "2. filter() Menyaring Data Cocok",
      "state": "orders.filter(({ status }) => status === 'paid')",
      "note": "Langsung melakukan destructuring properti status di parameter dan menghasilkan array baru."
    },
    {
      "label": "3. map() Mengubah Bentuk Data",
      "state": ".map(({ id, amount }) => ({ id, label: `Order #${id}`, amount }))",
      "note": "Memakai template literal dan shorthand property untuk membentuk DTO output yang rapi."
    },
    {
      "label": "4. reduce() Agregasi dengan Nilai Awal",
      "state": ".reduce((sum, row) => sum + row.amount, 0)",
      "note": "Selalu sertakan nilai awal akumulator (0 atau {}) agar array kosong tidak melempar TypeError."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan `map`/`filter`/`reduce` + spread** untuk payload API, transformasi DTO, dan array hingga puluhan ribu baris: kode lebih deklaratif, mudah dibaca, dan minim bug mutasi.
- **Hindari merangkai 5+ `.map().filter()`** pada jutaan baris data dalam satu loop panas karena setiap langkah mengalokasikan array perantara; gunakan satu loop `for...of` atau stream di kasus tersebut.
- **Ingat spread bersifat dangkal (shallow):** `{ ...user }` hanya menyalin level teratas. Object bersarang seperti `user.address` masih berbagi referensi—pakai `structuredClone(user)` jika butuh salinan mendalam (deep copy).

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Memanggil `.sort()` langsung pada array bersama**
```javascript
// BURUK: sort() mengubah urutan cachedProducts asli!
const cheapest = cachedProducts.sort((a, b) => a.price - b.price);

// BAIK: salin dulu dengan spread
const cheapest = [...cachedProducts].sort((a, b) => a.price - b.price);
```

**Anti-Pattern 2: Memakai `||` alih-alih `??` untuk nilai default angka**
```javascript
// BURUK: angka 0 dianggap falsy sehingga diskon 0 malah berubah jadi 10!
const discount = input.discount || 10;

// BAIK: nullish coalescing hanya memakai default saat null atau undefined
const discount = input.discount ?? 10;
```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa memodifikasi array atau object bersama secara langsung dengan push/sort menyebabkan bug tersembunyi di handler backend, dan bagaimana const, spread, serta map/filter/reduce mencegahnya.
