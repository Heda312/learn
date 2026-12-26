# Mini Capstone: Pipeline Churn Bebas Leakage dengan Temporal Split & Gerbang Kalibrasi

Bangun pipeline pemodelan subscription-churn end-to-end berbasis pure NumPy (`churn_capstone.py`) yang memenuhi kebersihan temporal split secara ketat, membuang kolom target-proxy pasca-kejadian, menangani missing numeric values + class imbalance, menghitung ROC-AUC / F1 / log-loss / `baseline_beat`, serta menghasilkan laporan `metrics.json` siap Colab yang kompatibel dengan `POST /api/labs/ml-report`.

## Kriteria Penerimaan (`churn_capstone.py`)
Implementasikan `run_churn_pipeline(dataset=None, output_path="metrics.json")`:
1. **Buang Post-Event Leakage:** Kecualikan `"cancellation_reason_code"` (`LEAKY_COL_IDX = 4`) sebelum proses fitting atau prediksi apa pun.
2. **Temporal Split Kronologis:** Pisahkan baris secara ketat berdasarkan `event_month` (`train`: bulan 1–9, `val`: bulan 10–12) sehingga `max(train_months) < min(val_months)`.
3. **Imputasi & Standardisasi Train-Only:** Lakukan fit median per-fitur serta `(mean_, std_)` secara ketat HANYA pada bulan training (`X_train`); transform `X_val` dan batch baru di masa depan menggunakan parameter training yang dibekukan tersebut.
4. **Class-Weighted GD + Pemilihan Threshold Validasi:** Latih logistic regression ber-regularisasi L2 yang stabil secara numerik pada `X_train` terstandardisasi, lalu pilih `threshold` secara ketat pada `X_val` untuk memaksimalkan F1 kelas positif.
5. **Kontrak Metrik & Laporan (`metrics.json`):**
   - `val_f1` di rentang `[0.78, 0.95]`, `roc_auc >= 0.84`, `val_loss <= 0.45`, `baseline_beat >= 0.25`.
   - `split_meta`: `{ train_rows, val_rows, scaler_fit_on_train_only: true, no_target_leakage: true }`.
   - Kembalikan dict yang berisi `train_months`, `val_months`, `medians`, `mean`, `std`, `weights`, `bias`, `threshold`, `predict_proba`, dan `report`.
