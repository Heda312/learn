# Case 3 (Production Fire): Silently Inflated 0.99 Offline Validation F1 Collapsing in Production

## Incident Summary
Read `incident.log` and audit `broken_pipeline.py`. The model passed CI with `val_f1 = 0.985`, yet in live shadow deployment F1 dropped to `0.49`.

Diagnose and fix **all 3 silent ML leakage bugs** inside `broken_pipeline.py`:
1. **Pre-split full-dataset scaling & target-encoding leakage:** `StandardScaler` AND `customer_target_rate` encoding are computed across ALL rows BEFORE splitting.
2. **Customer-group split contamination:** A random row permutation splits repeated sessions from the same `customer_id` across both `train` and `val`, letting the model memorize customer-specific noise/IDs instead of generalizing to unseen customers.
3. **Misleading evaluation & fake `split_meta`:** Fix the pipeline so `run_fixed_pipeline(data=None, output_path="metrics.json")` performs a strict **group split by `customer_id`** (zero overlapping customer IDs between train and val), fits scaling strictly on `X_train` (no customer target-encoding leak), achieves honest `val_f1` in `[0.75, 0.93]` and `val_loss <= 0.48`, generalizes within `0.06` F1 to an unseen out-of-group cohort, and writes an honest `metrics.json`.
