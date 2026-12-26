# Permukaan Loss, Feature Conditioning & Stabilitas Numerik pada Gradient Descent

## 1. Masalah di Dunia Nyata
Sebuah tim membangun binary classifier kustom menggunakan NumPy dengan fitur CRM mentah (`account_age_days` pada rentang `[1, 365]` dan `annual_spend_cents` pada rentang `[0, 50_000_000]`). Dengan `learning rate` `lr = 0.05`, nilai loss langsung meledak ke `inf` dan `NaN` pada langkah ke-4. Menurunkan `lr` menjadi `1e-12` memang menghentikan overflow, tetapi setelah 10.000 epoch bobot pada fitur `account_age_days` nyaris tidak bergerak dan performa model justru lebih buruk daripada tebakan acak konstan.

## 2. Cara Kerja di Balik Layar
Binary logistic regression memprediksi probabilitas $\hat{p} = \sigma(Xw + b)$ dan meminimalkan binary cross-entropy (BCE) dengan regularisasi L2:
- **Sigmoid yang stabil secara numerik:** Formula naif `1 / (1 + np.exp(-z))` mengalami overflow IEEE-754 `float64` saat $z < -709$. Evaluasi secara piecewise (`z >= 0` memakai `1 / (1 + exp(-z))`; `z < 0` memakai `exp(z) / (1 + exp(z))`) menjaga seluruh nilai antara tetap di rentang `[0, 1]` tanpa overflow.
- **Gradien analitik:** Gradien dari BCE + $\frac{\lambda}{2n}\|w\|^2$ terhadap $w$ dan $b$ adalah:
  - $\nabla_w L = \frac{1}{n} X^T (\hat{p} - y) + \frac{\lambda}{n} w$
  - $\nabla_b L = \frac{1}{n} \sum_i (\hat{p}_i - y_i)$
- **Feature conditioning:** Kelengkungan (eigenvalue matriks Hessian) permukaan loss berskala mengikuti varians fitur. Ketika satu fitur memiliki skala $10^5\times$ lebih besar dari fitur lainnya, kontur loss meregang menjadi jurang (canyon) yang sangat sempit dan panjang. Satu `learning rate` global secara bersamaan menjadi **terlalu besar** di sepanjang dinding jurang yang curam (menyebabkan divergensi zig-zag) dan **terlalu kecil** di sepanjang dasar lembah yang landai (menyebabkan konvergensi macet). Menstandardisasi setiap fitur menjadi mean nol dan varians satu (HANYA memakai statistik split training) mengubah jurang tersebut menjadi mangkuk mendekati bola sehingga gradient descent melangkah lurus menuju titik optimum.

```mermaid
flowchart LR
    X["X_train Terstandardisasi"] --> Logits["z = X @ w + b"]
    Logits --> Sig["Sigmoid Stabil p = sigma(z)"]
    Sig --> Loss["Clipped BCE + L2 Loss"]
    Sig --> Grad["grad_w = X.T @ (p - y) / n + (l2/n)*w"]
    Grad --> Update["w <- w - lr * grad_w; b <- b - lr * grad_b"]
    Update -->|"Epoch Berikutnya"| Logits
```

```step-through
{
  "title": "Satu Iterasi Gradient Descent Ter-vektorisasi pada Fitur Terstandardisasi",
  "steps": [
    {
      "label": "1. Forward Logits & Sigmoid Stabil",
      "state": "z = X @ w + b (shape: [n]); p = stable_sigmoid(z) in (0, 1)",
      "note": "Sigmoid piecewise menghindari overflow exp(1000) meskipun outlier menghasilkan logit negatif yang sangat besar."
    },
    {
      "label": "2. Pemantauan Loss Ter-regularisasi",
      "state": "p_clip = np.clip(p, 1e-12, 1 - 1e-12); loss = -mean(y*log(p_clip) + (1-y)*log(1-p_clip)) + (l2/(2*n))*sum(w**2)",
      "note": "Melakukan clipping probabilitas secara ketat di dalam (0, 1) mencegah log(0) -> -inf sambil mempertahankan gradien yang presisi."
    },
    {
      "label": "3. Gradien Backward Ter-vektorisasi",
      "state": "grad_w = (X.T @ (p - y)) / n + (l2 / n) * w; grad_b = mean(p - y)",
      "note": "Perhatikan bahwa bias b TIDAK diberi regularisasi L2—memberi penalti pada b membiaskan probabilitas base-rate pada dataset imbalanced."
    },
    {
      "label": "4. Verifikasi Finite-Difference",
      "state": "max(|grad_w - (L(w + eps) - L(w - eps)) / (2 * eps)|) < 1e-5",
      "note": "Sebelum memercayai implementasi gradien kustom mana pun, verifikasi secara numerik terhadap central finite differences."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Full-batch gradient descent** memberikan penurunan loss yang deterministik, mulus, dan monoton pada masalah konveks (hingga ~100 ribu baris di RAM), sehingga proses debugging jauh lebih mudah.
- **JANGAN gunakan full-batch GD** ketika dataset melebihi kapasitas memori atau berisi jutaan baris—beralihlah ke mini-batch SGD/Adam agar setiap langkah memperbarui parameter setelah memindai batch kecil.
- **Feature scaling / standardisasi** sangat krusial untuk model linear berbasis gradien, SVM, dan neural network, sedangkan decision tree berbasis pemisahan sumbu (XGBoost/Random Forest) bersifat invarian terhadap penskalaan fitur monotonik.

## 4. Anti-Pattern di Produksi
1. **Penggunaan `np.exp(-z)` dan `np.log(p)` tanpa proteksi yang diam-diam menghasilkan bobot `NaN`:**
   ```python
   # Buruk: exp(-(-1000)) overflow menjadi inf; log(0.0) menghasilkan -inf -> NaN
   p = 1.0 / (1.0 + np.exp(-z))
   loss = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

   # Baik: sigmoid piecewise yang stabil + clipping probabilitas
   p = np.where(z >= 0, 1.0 / (1.0 + np.exp(-np.clip(z, -500, 500))), np.exp(np.clip(z, -500, 500)) / (1.0 + np.exp(np.clip(z, -500, 500))))
   p_safe = np.clip(p, 1e-12, 1.0 - 1e-12)
   ```
2. **Memberi regularisasi L2 pada intercept `b` bersama bobot `w`:**
   ```python
   # Buruk: menyusutkan intercept ke arah 0, mendorong probabilitas prediksi ke 0.5 pada data imbalanced 95:5
   grad_b = np.mean(p - y) + (l2_lambda / n) * b

   # Baik: terapkan penalti L2 hanya pada bobot fitur w
   grad_b = np.mean(p - y)
   ```

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2-3 kalimat mengapa fitur yang tidak diskalakan dengan rentang magnitudo yang jauh berbeda (seperti usia 18-80 vs pendapatan tahunan 0-5.000.000) menyebabkan gradient descent bergerak zig-zag atau divergen kecuali learning rate dibuat sangat kecil.
