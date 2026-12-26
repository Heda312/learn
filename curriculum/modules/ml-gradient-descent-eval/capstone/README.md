# Mini Capstone: Temporal-Split Leak-Free Churn Pipeline & Calibration Gate

Build an end-to-end pure NumPy subscription-churn modeling pipeline (`churn_capstone.py`) that satisfies strict temporal split hygiene, excludes post-event target-proxy columns, handles missing numeric values + class imbalance, computes ROC-AUC / F1 / log-loss / `baseline_beat`, and generates a Colab-ready `metrics.json` report compatible with `POST /api/labs/ml-report`.

## Acceptance Criteria (`churn_capstone.py`)
Implement `run_churn_pipeline(dataset=None, output_path="metrics.json")`:
1. **Drop Post-Event Leakage:** Exclude `"cancellation_reason_code"` (`LEAKY_COL_IDX = 4`) before any fitting or prediction.
2. **Chronological Temporal Split:** Split rows strictly by `event_month` (`train`: months 1–9, `val`: months 10–12) so `max(train_months) < min(val_months)`.
3. **Train-Only Imputation & Standardization:** Fit per-feature medians and `(mean_, std_)` strictly on training months (`X_train`) ONLY; transform `X_val` and future unseen batches using those frozen training parameters.
4. **Class-Weighted GD + Validation Threshold Selection:** Train numerically stable L2-regularized logistic regression on scaled `X_train` and select `threshold` strictly on `X_val` to maximize positive-class F1.
5. **Metrics & Report Contract (`metrics.json`):**
   - `val_f1` in `[0.78, 0.95]`, `roc_auc >= 0.84`, `val_loss <= 0.45`, `baseline_beat >= 0.25`.
   - `split_meta`: `{ train_rows, val_rows, scaler_fit_on_train_only: true, no_target_leakage: true }`.
   - Return dict containing `train_months`, `val_months`, `medians`, `mean`, `std`, `weights`, `bias`, `threshold`, `predict_proba`, and `report`.
