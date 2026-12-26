# Case 1 (Clean Build): Train-Only Scaling, Validation Threshold Tuning & Metrics Reporter

Build a clean, leak-free NumPy classification pipeline for poorly-conditioned features (`age` vs `annual_spend_cents`) that fits preprocessing strictly on `X_train`, tunes the probability threshold on `X_val` ONLY, compares against a majority-class baseline, and writes `metrics.json` for LearnForge's `POST /api/labs/ml-report`.

## Requirements (`pipeline.py`)
1. `TrainOnlyStandardScaler`:
   - `fit(X_train)`: stores `self.mean_` and `self.std_` (replacing zero std entries with `1.0` to prevent division by zero).
   - `transform(X)`: raises `RuntimeError` or `ValueError` if called before `fit()`, then returns `(X - self.mean_) / self.std_`.
   - `fit_transform(X_train)`: fits and transforms `X_train`.
2. `fit_and_evaluate(X_train, y_train, X_val, y_val, lr=0.25, epochs=500, l2_lambda=0.01)`:
   - Fits `TrainOnlyStandardScaler` STRICTLY on `X_train` (never touching `X_val` during fitting!).
   - Trains logistic regression via gradient descent on scaled `X_train`.
   - Sweeps probability thresholds in `[0.15, 0.85]` on `X_val` to maximize positive-class F1.
   - Computes `val_f1`, `val_loss`, majority-baseline F1 (`baseline_f1`), and `baseline_beat = val_f1 - baseline_f1`.
   - Returns `{"scaler": scaler, "weights": w, "bias": float(b), "threshold": float(best_t), "metrics": {"val_f1": ..., "val_loss": ..., "baseline_beat": ...}}`.
3. `run_benchmark(output_path="metrics.json")`:
   - Runs `fit_and_evaluate` on the unscaled synthetic dataset (`make_ill_conditioned_dataset`), writes `metrics.json` matching `MlLabReportPayloadSchema`, and returns the report dict.
   - Target thresholds (`module.yaml`): `val_f1 >= 0.82`, `val_loss <= 0.42`, `baseline_beat >= 0.15`.
