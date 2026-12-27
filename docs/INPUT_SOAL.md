# LearnForge — Template Input Soal & Konfigurasi Kurikulum

File ini dipakai untuk **menambah soal secara manual** atau **menyiapkan brief untuk AI Agent** agar diubah menjadi file kurikulum valid (`pretest.json`, `posttest.json`, `module.yaml`, `lessons/*.md`, `labs/`, `capstone/`).

> **Dokumen Resmi untuk AI Agents:**
> - [CURRICULUM_SPEC.md](../CURRICULUM_SPEC.md) — Aturan utama AI Curriculum Author (struktur folder, pedagogi anti-slop, 4 tipe soal, grader `tests/grade.sh`, rubric).
> - [AGENTS.md](../AGENTS.md) — Aturan engineering platform (dilarang ubah `apps/` & `packages/` saat authoring kurikulum).
> - [docs/BLUEPRINT.md](./BLUEPRINT.md) — Section 7 (ringkasan schema kurikulum & assessment).
> - Source of truth schema Zod di kode: `packages/shared/src/assessment.ts`, `packages/shared/src/curriculum.ts`, `packages/validator/src/validate.ts`.

---

## 1. Cara Pakai Cepat

### Opsi 0 — Pakai **Editor Kurikulum** Langsung di Web Portal (`/editor`) *(Tercepat & Aman untuk `git pull`)*
1. Buka menu **Editor Kurikulum** (`/editor`) di sidebar Web Portal.
2. **Tab Modul & Materi:**
   - Upload file **`.zip`** folder modul standar (`module.yaml`, `lessons/*.md`, `pretest.json`, `posttest.json`, `capstone/`, `labs/*/starter/*`) atau bundel **`.json`**, ataupun klik **Buat Modul Baru**.
   - Tinjau & edit metadata, penempatan Learning Path/Milestone, susunan unit, dan isi Markdown pada **layar Konfirmasi Editor**, lalu klik **Konfirmasi & Simpan Modul**.
   - Pilih modul mana pun yang sudah ada untuk mengedit susunan/materi, **Export `.zip`/`.json`**, atau **Reset ke Versi Git**.
3. **Tab Question Editor** *(juga bisa dibuka lewat `/questions`)*:
   - Pilih modul & jenis tes (`Pre-test` / `Post-test`), langsung lihat & edit seluruh soal aktif sesuai bahasa aplikasi (`ID` default / `EN`, dengan toggle bahasa konten `ID | EN`), geser urutan atas/bawah, tambah/hapus soal, atau **Import/Export JSON**.
   - Seluruh perubahan disimpan di **SQLite Overlay** (`custom_modules`, `custom_path_placements`, `custom_questions`, `custom_question_sets`) sehingga file Git di `curriculum/` tetap read-only.

### Opsi A — Tulis Draft di File Ini, Lalu Suruh AI Agent Konversi ke File Git
1. Isi bagian **Draft Input Manual** di bawah ini (tidak perlu pusing escape `\n` atau regex JSON).
2. Kirim prompt ini ke AI Agent:

```text
Baca CURRICULUM_SPEC.md, packages/shared/src/assessment.ts, dan docs/INPUT_SOAL.md.
Tolong konversi semua draft soal / konfigurasi di docs/INPUT_SOAL.md ke file kurikulum yang sesuai di bawah curriculum/.
- Sediakan konten bilingual (Bahasa Indonesia sebagai default via *.id.md / *_id dan Bahasa Inggris sebagai pasangan), namun pastikan seluruh nama (Learning Path, Milestone, Module, Lesson/Materi, Lab, Capstone) dan istilah teknis tetap menggunakan Bahasa Inggris.
- Jangan ubah file apa pun di apps/ atau packages/.
- Setelah selesai, jalankan `pnpm validate:curriculum` sampai PASS (exit code 0).
```

### Opsi B — Edit Langsung File JSON/YAML
1. Copy template dari **Bagian 4** (soal quiz) atau **Bagian 5** (konfigurasi modul/lab/capstone) ke `curriculum/modules/<module_id>/`.
2. Jalankan validasi:
   ```bash
   pnpm validate:curriculum
   ```
3. Reload kurikulum ke server yang sedang jalan lewat tombol **Sync Curriculum** di Web Portal (atau `POST /api/curriculum/sync`). Tidak perlu rebuild container/server.

---

## 2. Konfigurasi Target & Penilaian (Isi Bagian Ini)

```yaml
# === TARGET OPERASI ===
aksi: tambah_soal_ke_modul_existing   # tambah_soal_ke_modul_existing | buat_modul_baru | update_konfigurasi
target_module_id: web-http-rest-internals
# Modul yang sudah ada saat ini:
# - web-http-rest-internals
# - web-sql-transactions-indexing
# - net-docker-reverse-proxy
# - ml-gradient-descent-eval
# - sample-http

target_file: posttest                 # pretest | posttest | both
bahasa_draft: id                      # id | en | bilingual (AI akan lengkapi bahasa pasangannya)

# === KONFIGURASI THRESHOLD MODULE (opsional, jika mau ubah di module.yaml) ===
pretest_skip_score: 80                # Skor >= ini otomatis men-skip unit basic (feynman + lab-0 + lab-1)
posttest_pass_score: 80               # Syarat lulus post-test (bobot 20% dari progress modul)

# === JIKA BUAT MODUL BARU (abaikan jika hanya tambah soal ke modul existing) ===
new_module:
  id: ""                              # wajib kebab-case: web-*, net-*, ml-*, atau core-*
  title_id: ""
  title_en: ""
  domain: web                         # web | network | ml
  difficulty: intermediate            # beginner | intermediate | advanced
  estimated_hours: 6
  prerequisites: []                   # daftar module_id lain yang sudah ada
  register_in_paths:                  # wajib minimal 1 file di curriculum/paths/*.yaml
    - fullstack-web
  milestone_id: ""                    # id milestone di path tersebut
```

---

## 3. Draft Input Soal Manual (Copy-Paste Blok Sesuai Jenis Soal)

> **Catatan Pedagogi:** Hindari hafalan definisi (mis. *"Apa kepanjangan HTTP?"*). Fokus pada debugging, urutan langkah produksi, perbaikan konfigurasi/kode satu baris, atau keputusan trade-off dari log/metrik nyata.

---

### Tipe 1: `spot_the_bug` (Klik Baris yang Salah)
*Cocok untuk: bug logika, celah keamanan, salah konfigurasi, data leakage. Boleh 1 atau lebih baris bug.*

```markdown
- **ID Soal (opsional):** post-q-contoh-bug
- **Target:** posttest
- **Bahasa Kode:** javascript
- **Pertanyaan / Prompt:**
  Endpoint ini memotong respons JSON saat ada emoji dan merusak koneksi keep-alive. Pilih baris yang menyebabkan bug.
- **Kode:**
```javascript
export function serialize(obj) {
  const body = JSON.stringify(obj);
  const len = body.length;
  return `HTTP/1.1 200 OK\r\nContent-Length: ${len}\r\n\r\n${body}`;
}
```
- **Baris Bug (mulai dari baris 1):** [3]
- **Penjelasan (kenapa benar & kenapa opsi lain salah):**
  Content-Length menghitung byte UTF-8, bukan panjang string UTF-16. Harus pakai Buffer.byteLength(body, 'utf8').
```

---

### Tipe 2: `parsons_order` (Urutkan Langkah / Potongan Kode)
*Cocok untuk: pipeline request, urutan troubleshooting insiden, pipeline preprocessing ML. Tulis dalam urutan BENAR (UI otomatis mengacaknya).*

```markdown
- **ID Soal (opsional):** post-q-contoh-urutan
- **Target:** posttest
- **Pertanyaan / Prompt:**
  Urutkan langkah aman untuk memproses POST /orders di produksi.
- **Urutan Benar (atas ke bawah):**
  1. Cek Content-Type dan batas maksimum ukuran body
  2. Parse JSON dalam try/catch (balas 400 jika invalid)
  3. Validasi skema field & range angka (balas 422 jika invalid)
  4. Cek Idempotency-Key sebelum menulis ke database
  5. Simpan order dan balas 201 Created
- **Penjelasan:**
  Validasi transport & parsing harus selesai sebelum validasi domain dan mutasi state/idempotency.
```

---

### Tipe 3: `config_fix` (Isi Bagian Kosong `____`)
*Cocok untuk: melengkapi 1 baris kode, query SQL, direktif Nginx/Docker, atau perintah Linux.*

```markdown
- **ID Soal (opsional):** post-q-contoh-config
- **Target:** posttest
- **Pertanyaan / Prompt:**
  Lengkapi opsi signal agar fetch() otomatis abort jika upstream menggantung melebihi timeoutMs.
- **Template (pakai `____` minimal 3 underscore untuk tempat kosong):**
  const res = await fetch(url, { signal: ____ });
- **Jawaban yang Diterima (tulis contoh jawaban sah; AI akan buatkan regex-nya):**
  - AbortSignal.timeout(timeoutMs)
- **Penjelasan:**
  AbortSignal.timeout(timeoutMs) otomatis meng-abort request setelah timeoutMs tanpa perlu cleanup setTimeout manual.
```

---

### Tipe 4: `scenario_choice` (Pilihan Skenario / Trade-off)
*Cocok untuk: analisis potongan log, pemilihan HTTP status code, arsitektur, atau metrik ML.*

```markdown
- **ID Soal (opsional):** post-q-contoh-skenario
- **Target:** posttest
- **Pertanyaan / Prompt:**
  Klien mengirim DELETE /orders/42 ke route yang hanya mendukung GET dan PATCH. Respons mana yang paling tepat sesuai RFC 9110?
- **Pilihan:**
  - A: 405 Method Not Allowed + header Allow: GET, PATCH
  - B: 404 Not Found agar endpoint tersembunyi
  - C: 400 Bad Request karena method tidak didukung
  - D: 501 Not Implemented
- **Jawaban Benar:** A
- **Penjelasan:**
  405 menandakan resource ada tapi method dilarang dan mewajibkan header Allow. 501 hanya jika server sama sekali tidak mengenal verb HTTP tersebut.
```

---

### Draft Konfigurasi Soal Lainnya (Opsional: Feynman / Lab / Capstone)

Isi bagian di bawah ini hanya jika kamu juga mau menambah/mengubah soal selain quiz `pretest.json`/`posttest.json`:

```markdown
#### A. Feynman Gate (Pertanyaan Konsep 2-3 Kalimat)
- **Unit ID:** lesson-3-contoh
- **File Materi:** lessons/03-contoh.md
- **Prompt Feynman (jangan tanya definisi, tanya mekanisme sebab-akibat):**
  Jelaskan dalam 2-3 kalimat mengapa ...
- **Visual yang Diinginkan:** mermaid | step-through

#### B. Lab Coding (`labs/<lab_id>/`)
- **Unit ID:** lab-1-contoh
- **Level:** under_the_hood | clean_build | messy_reality | production_fire
- **Runtime:** web | network | ml
- **Judul:** ...
- **Ringkasan Masalah / Kasus:** ...
- **Kriteria Pass di `tests/grade.sh` (wajib ada >= 1 negative/edge-case test):**
  1. Happy path: ...
  2. Negative / edge case: ...
- **Jika `runtime: ml`, threshold metrik (`ml_thresholds`):**
  - val_f1 min: 0.80
  - val_loss max: 0.40
  - sanity gate (mis. scaler fit di train only / cek leakage): ...

#### C. Mini Capstone & Grill Me (`capstone/`)
- **Unit ID:** capstone-contoh
- **Runtime:** web | network | ml
- **Judul:** ...
- **Pass Criteria (`rubric.json`):**
  - ...
- **Pertanyaan Grill Me (`rubric.json` & `module.yaml`):**
  - ...
```

---

## 4. Referensi Schema JSON Resmi (`pretest.json` & `posttest.json`)

Schema ini 100% mengikuti `packages/shared/src/assessment.ts` dan logika penilaian di `apps/server/src/services/assessments.ts`.

```json
{
  "module_id": "web-http-rest-internals",
  "test_type": "posttest",
  "questions": [
    {
      "id": "post-q1-bug",
      "kind": "spot_the_bug",
      "prompt": "English question prompt...",
      "prompt_id": "Pertanyaan dalam Bahasa Indonesia...",
      "language": "javascript",
      "code": "line 1\nline 2\nline 3",
      "correct_lines": [2],
      "explanation": "English explanation...",
      "explanation_id": "Penjelasan dalam Bahasa Indonesia..."
    },
    {
      "id": "post-q2-order",
      "kind": "parsons_order",
      "prompt": "Order the steps...",
      "prompt_id": "Urutkan langkah-langkah...",
      "items": [
        { "id": "s1", "text": "Step 1 (EN)", "text_id": "Langkah 1 (ID)" },
        { "id": "s2", "text": "Step 2 (EN)", "text_id": "Langkah 2 (ID)" }
      ],
      "correct_order": ["s1", "s2"],
      "explanation": "English explanation...",
      "explanation_id": "Penjelasan Bahasa Indonesia..."
    },
    {
      "id": "post-q3-config",
      "kind": "config_fix",
      "prompt": "Fill in the missing token...",
      "prompt_id": "Lengkapi bagian yang kosong...",
      "template_with_blank": "const res = await fetch(url, { signal: ____ });",
      "accepted_patterns": [
        "^AbortSignal\\.timeout\\(\\s*timeoutMs\\s*\\)$"
      ],
      "explanation": "English explanation...",
      "explanation_id": "Penjelasan Bahasa Indonesia..."
    },
    {
      "id": "post-q4-scenario",
      "kind": "scenario_choice",
      "prompt": "Scenario prompt...",
      "prompt_id": "Prompt skenario...",
      "options": [
        { "id": "opt-a", "text": "Option A (EN)", "text_id": "Opsi A (ID)" },
        { "id": "opt-b", "text": "Option B (EN)", "text_id": "Opsi B (ID)" }
      ],
      "correct_option_id": "opt-a",
      "explanation": "English explanation...",
      "explanation_id": "Penjelasan Bahasa Indonesia..."
    }
  ]
}
```

### Aturan Validasi & Perilaku Penilaian (Wajib Tahu)
| Bagian | Aturan / Perilaku di LearnForge |
|---|---|
| `module_id` & `test_type` | `module_id` harus sama persis dengan nama folder modul; `test_type` harus `"pretest"` (untuk `pretest.json`) atau `"posttest"` (untuk `posttest.json`). |
| `id` soal | Wajib unik dalam satu file (tidak boleh duplikat). |
| Bahasa Konten | Seluruh materi, deskripsi, prompt, rubrik, dan soal mengikuti bahasa aplikasi (`ID` default / `EN`) melalui `*.id.md`, `README.id.md`, dan field `*_id` (`prompt_id`, `explanation_id`, `text_id`, `description_id`, `feynman_prompt_id`). **Nama proper** (nama Learning Path, Milestone, Modul, Materi/Lesson, Lab, Capstone) serta **istilah teknis** wajib tetap dalam **Bahasa Inggris**. |
| `spot_the_bug` | Nomor baris 1-indexed, tidak boleh duplikat, tidak boleh melebihi jumlah baris di `code`. Jika `correct_lines` lebih dari 1 baris, user harus memilih semua baris tersebut secara persis. |
| `parsons_order` | Minimal 2 item; `items[].id` unik; `correct_order` wajib memuat **semua** `items[].id` tepat satu kali. UI mengacak urutan awal secara deterministik. |
| `config_fix` | Gunakan minimal 3 underscore (`____`) di `template_with_blank` agar tampil sebagai kotak highlight. Grader menjalankan `.trim()` lalu mencocokkan dengan `new RegExp(pattern)` (case-sensitive; di JSON backslash harus di-escape dua kali seperti `\\s+`). |
| `scenario_choice` | Minimal 2 opsi; `options[].id` unik; `correct_option_id` wajib cocok dengan salah satu `options[].id`. |
| **5-Minute Warmup** | Tidak perlu file terpisah. Server otomatis menarik item warmup dari `mistake_logs` dan soal `posttest.json` pada modul yang sudah pernah dicoba (memprioritaskan soal yang sebelumnya salah). |

---

## 5. Referensi Konfigurasi Kurikulum Lainnya

### A. `module.yaml` (Metadata, Threshold, & Daftar Unit)
```yaml
id: web-contoh-modul             # wajib sama dengan nama folder, kebab-case
title: "English Title"
title_id: "Judul Bahasa Indonesia"
domain: web                      # web | network | ml
difficulty: intermediate         # beginner | intermediate | advanced
estimated_hours: 6
prerequisites:                   # daftar module_id lain (tanpa circular dependency)
  - web-http-rest-internals
pass_thresholds:
  pretest_skip_score: 80         # 0..100 (skor >= ini auto-skip feynman + lab under_the_hood/clean_build)
  posttest_pass_score: 80        # 0..100
units:
  - id: lesson-1-topik
    type: feynman
    title: "Lesson Title (EN)"
    title_id: "Judul Materi (ID)"
    file: lessons/01-topik.md
    file_id: lessons/01-topik.id.md   # opsional; atau otomatis deteksi *.id.md
    feynman_prompt: "Explain in 2-3 sentences..."
    feynman_prompt_id: "Jelaskan dalam 2-3 kalimat..."
  - id: lab-0-dasar
    type: lab
    level: under_the_hood        # under_the_hood | clean_build | messy_reality | production_fire
    lab_runtime: web             # web | network | ml (network wajib ada starter/docker-compose.yml)
    title: "Lab 0: ..."
    title_id: "Lab 0: ..."
  - id: capstone-proyek
    type: capstone
    lab_runtime: web
    title: "Mini Capstone: ..."
    title_id: "Mini Capstone: ..."
    grill_me_focus:
      - "Architectural review focus (EN)..."
    grill_me_focus_id:
      - "Fokus pertanyaan review arsitektur (ID)..."
```

### B. `capstone/rubric.json`
```json
{
  "module_id": "web-contoh-modul",
  "pass_criteria": ["Criterion 1 (EN)"],
  "pass_criteria_id": ["Kriteria 1 (ID)"],
  "grill_me_questions": ["Question 1 (EN)"],
  "grill_me_questions_id": ["Pertanyaan 1 (ID)"]
}
```
*(Brief capstone disimpan di `capstone/README.md` dan opsional `capstone/README.id.md`.)*

### C. `curriculum/paths/<path_id>.yaml`
Setiap modul baru **wajib** didaftarkan di minimal 1 file path agar tidak ditolak oleh `pnpm validate:curriculum` sebagai orphan module. Nama file stem harus sama dengan field `id`.

```yaml
id: fullstack-web
title: "Fullstack Web Engineering"
title_id: "Rekayasa Web Fullstack"
description: "..."
description_id: "..."
milestones:
  - id: m1-foundations
    title: "Milestone 1: ..."
    title_id: "Milestone 1: ..."
    modules:
      - web-http-rest-internals
```

### D. Bobot Progress Otomatis (Compute on Read)
Persentase modul tidak disimpan manual, melainkan dihitung otomatis oleh server:
- **Feynman Gate:** 10%
- **Labs (dibagi rata ke semua lab di modul):** 40%
- **Post-test:** 20%
- **Mini Capstone + Grill Me:** 30%
