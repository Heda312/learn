# Kebersihan Train/Val/Test Split, Leakage Preprocessing & Metrik Evaluasi Data Imbalanced

## 1. Masalah di Dunia Nyata
Sebuah pipeline deteksi fraud lolos review offline dengan validation F1 `0.985` dan akurasi `99.1%`. Begitu diluncurkan pada live shadow traffic, F1 di dunia nyata langsung runtuh ke `0.49` dan false alarm membanjiri tim investigator. Post-mortem mengungkap tiga bug diam-diam: (1) scaler dan target encoder di-fit pada seluruh file CSV sebelum split, (2) random row shuffling membagi beberapa sesi berulang dari pelanggan yang sama ke train dan validation sekaligus, dan (3) kolom pasca-kejadian `chargeback_settlement_code` tertinggal di dalam matriks fitur.

## 2. Cara Kerja di Balik Layar
Metrik offline hanya dapat mengestimasi generalisasi produksi jika split validasi mematuhi **batas informasi yang persis sama** dengan live inference:

1. **Split Terlebih Dahulu, Preprocessing Kemudian:** Partisi baris SEBELUM menghitung mean, standard deviation, median imputation, PCA, atau target encoding apa pun. Lakukan `.fit()` transformer secara ketat hanya pada `X_train`, lalu panggil `.transform()` HANYA pada `X_val` dan `X_test`.
2. **Patuhi Grup Entitas & Arah Waktu:** Ketika user/pelanggan yang sama muncul berkali-kali atau label bergantung pada perilaku masa depan (churn, fraud), random row split membocorkan sinyal masa depan dan penghafalan entitas ke dalam validasi. Gunakan **group split** (nol `customer_id` yang tumpang tindih) atau **temporal split kronologis** (`max(train_time) < min(val_time)`).
3. **Eliminasi Target-Proxy Leakage:** Kolom apa pun yang terisi *saat* atau *setelah* kejadian target berlangsung (misalnya `refund_status`, `cancellation_ticket_id`) menghasilkan skor offline yang tinggi secara tidak realistis (`0.98+`), lalu bernilai nol atau rusak saat live inference.
4. **Metrik Data Imbalanced di Luar Akurasi:** Pada dataset dengan class imbalance 95:5, classifier konstan-nol yang trivial tetap mendapat akurasi 95% dengan F1 kelas positif `0.00`. Selalu evaluasi **Precision**, **Recall**, **F1**, **ROC-AUC**, **Log-Loss**, dan **`baseline_beat`** (peningkatan di atas baseline mayoritas/terstratifikasi yang trivial), serta lakukan tuning decision threshold secara ketat pada validation set—jangan pernah pada final test set.

```mermaid
flowchart TD
    Raw["Dataset Tabular Mentah"] --> Drop["Buang Kolom Post-Event / Target-Proxy"]
    Drop --> Split["Lakukan Group atau Chronological Split TERLEBIH DAHULU"]
    Split --> Train["Train Split (X_train, y_train)"]
    Split --> Val["Val Split (X_val, y_val)"]
    Split --> Test["Held-Out Test Split (Tidak Tersentuh)"]
    Train --> Fit["Fit Imputer + StandardScaler HANYA pada X_train"]
    Fit --> T1["Transform X_train -> Latih Class-Weighted GD"]
    Fit --> T2["Transform X_val -> Tuning Decision Threshold"]
    Fit --> T3["Transform X_test -> Satu Kali Audit Akhir"]
```

```step-through
{
  "title": "Mengapa Scaling Sebelum Split Gagal pada Uji Invariansi Perturbasi",
  "steps": [
    {
      "label": "1. Pipeline Bocor (Scaling Sebelum Split)",
      "state": "mu = mean(concat(X_train, X_val)); X_train_s = (X_train - mu) / std",
      "note": "Baris validasi secara langsung mengubah mu dan std, menggeser setiap fitur training dan pembaruan bobot."
    },
    {
      "label": "2. Injeksi Perturbasi Sentinel",
      "state": "Set X_val[0, 0] = 1e8; jalankan ulang pipeline training",
      "note": "Pada pipeline yang bocor, mu dan bobot terlatih w berubah drastis—membuktikan secara matematis bahwa data validasi bocor ke proses training."
    },
    {
      "label": "3. Pipeline Bebas Leakage (Fit Hanya pada Train)",
      "state": "scaler.fit(X_train); X_train_s = scaler.transform(X_train); X_val_s = scaler.transform(X_val)",
      "note": "Kini menginjeksi 1e8 ke X_val membuat scaler.mean_, scaler.std_, dan bobot model terlatih w tetap identik secara bit-for-bit."
    },
    {
      "label": "4. Metrik Jujur & Laporan Sanity",
      "state": "metrics.json -> { val_f1, val_loss, baseline_beat, split_meta: { scaler_fit_on_train_only: true, no_target_leakage: true } }",
      "note": "Baik grader offline maupun gerbang /api/labs/ml-report milik LearnForge memverifikasi threshold realistis dan jaminan anti-leakage."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Class-weighted binary cross-entropy + tuning threshold pada validasi** mempertahankan peringkat probabilitas terkalibrasi tanpa menciptakan baris sintetis; utamakan pendekatan ini dibandingkan naive random oversampling sebelum split (yang menduplikasi baris validasi ke dalam training dan memicu data leakage masif!).
- **Temporal split** bersifat mutlak (non-negotiable) untuk forecasting, churn, dan deteksi fraud, meskipun metrik validasinya tampak lebih rendah daripada random k-fold CV—angka yang lebih rendah itulah angka yang *jujur*.
- **JANGAN gunakan akurasi** sebagai metrik lulus/gagal setiap kali prevalensi kelas minoritas turun di bawah ~30%; optimalkan PR-AUC/F1 yang selaras dengan biaya bisnis asimetris antara false positive dan false negative.

## 4. Anti-Pattern di Produksi
1. **Memanggil `fit_transform` pada validation/test set:**
   ```python
   # Buruk: menghitung ulang mean/std pada baris validasi, menggeser sistem koordinat fitur
   X_train_s = scaler.fit_transform(X_train)
   X_val_s = scaler.fit_transform(X_val)

   # Baik: fit secara ketat pada X_train, transform X_val memakai statistik beku
   X_train_s = scaler.fit_transform(X_train)
   X_val_s = scaler.transform(X_val)
   ```
2. **Melakukan tuning threshold klasifikasi pada `y_test`:**
   ```python
   # Buruk: membocorkan label test ke pemilihan threshold sehingga test F1 menjadi terlalu optimistis
   best_t = max(thresholds, key=lambda t: f1_score(y_test, probs_test >= t))

   # Baik: pilih best_t hanya pada validasi, lalu terapkan best_t beku sekali pada test
   best_t = max(thresholds, key=lambda t: f1_score(y_val, probs_val >= t))
   test_f1 = f1_score(y_test, probs_test >= best_t)
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2-3 kalimat mengapa melakukan fit StandardScaler atau imputer missing-value pada seluruh dataset sebelum split menggelembungkan metrik validasi, dan mengapa akurasi 98% tetap bisa menggambarkan model fraud yang tidak berguna.
