# Case 2 (Messy Reality): Missing Values, 95:5 Class Imbalance & Target-Proxy Leakage Trap

Real fraud datasets suffer from ~5% positive prevalence (where predicting all zeros yields 95% accuracy and `0.00` F1), `NaN` missing sensor readings, skewed amounts, and post-event leakage columns (`chargeback_settlement_code`) populated *after* fraud is confirmed.

## Requirements (`messy_pipeline.py`)
Implement `LeakFreeFraudModel` and `train_and_report(output_path="metrics.json")`:
1. **Drop target-proxy leakage column:** `FEATURE_COLUMNS` includes `"chargeback_settlement_code"` (index 4). You MUST exclude it before fitting/predicting—leaving it in creates unrealistically inflated offline F1 (`> 0.97`) and fails the grader's inference-time perturbation sentinel!
2. **Train-only missing-value imputation + scaling:**
   - Compute per-column medians strictly on `X_train` (using `np.nanmedian`), impute `NaN`s, then fit standardization `(mean_, std_)` strictly on imputed `X_train`.
   - Transform `X_val` and unseen inference batches using ONLY those frozen training medians/means/stds.
3. **Class-weighted Gradient Descent + Validation Threshold Tuning:**
   - Weight positive examples by `pos_weight = n_neg / max(1, n_pos)` in BCE gradients so the classifier beats the trivial majority-class baseline (`0.00` F1).
   - Tune decision threshold `self.threshold_` on `(X_val, y_val)` to maximize positive-class F1.
4. **Target Thresholds (`module.yaml`):**
   - `val_f1` in `[0.72, 0.96]`, `precision >= 0.65`, `recall >= 0.65`, `baseline_beat >= 0.35`, and `metrics.json` conforming to `POST /api/labs/ml-report`.
