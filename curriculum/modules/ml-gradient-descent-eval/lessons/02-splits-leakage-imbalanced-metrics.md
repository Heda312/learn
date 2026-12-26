# Train/Val/Test Hygiene, Preprocessing Leakage & Imbalanced Evaluation Metrics

## 1. The Real-World Problem
A fraud-detection pipeline passed offline review with `0.985` validation F1 and `99.1%` accuracy. The moment it launched in live shadow traffic, real-world F1 collapsed to `0.49` and false alarms flooded investigators. Post-mortem revealed three silent bugs: (1) the scaler and target encoder were fit on the entire CSV before splitting, (2) random row shuffling split repeated sessions from the same customer across train and validation, and (3) a post-event `chargeback_settlement_code` column was left in the feature matrix.

## 2. How It Works Under the Hood
Offline metrics only estimate production generalization when the validation split obeys the **exact information boundary** of live inference:

1. **Split First, Preprocess Second:** Partition rows BEFORE computing ANY mean, standard deviation, median imputation, PCA, or target encoding. Fit transformers strictly on `X_train`, then call `.transform()` ONLY on `X_val` and `X_test`.
2. **Respect Entity Groups & Time Arrows:** When the same user/customer appears multiple times or labels depend on future behavior (churn, fraud), random row splits leak future and entity-memorization signals into validation. Use **group splits** (zero overlapping `customer_id`s) or **chronological temporal splits** (`max(train_time) < min(val_time)`).
3. **Eliminate Target-Proxy Leakage:** Any column populated *during* or *after* the outcome occurs (e.g., `refund_status`, `cancellation_ticket_id`) yields unrealistically high offline scores (`0.98+`) and zeroes out or breaks in live inference.
4. **Imbalanced Metrics Beyond Accuracy:** On a 95:5 imbalanced dataset, a trivial constant-zero classifier gets 95% accuracy and `0.00` positive-class F1. Always evaluate **Precision**, **Recall**, **F1**, **ROC-AUC**, **Log-Loss**, and **`baseline_beat`** (improvement over a trivial majority/stratified baseline), tuning the probability threshold strictly on the validation set—never on the final test set.

```mermaid
flowchart TD
    Raw["Raw Tabular Dataset"] --> Drop["Drop Post-Event / Target-Proxy Columns"]
    Drop --> Split["Group or Chronological Split FIRST"]
    Split --> Train["Train Split (X_train, y_train)"]
    Split --> Val["Val Split (X_val, y_val)"]
    Split --> Test["Held-Out Test Split (Untouched)"]
    Train --> Fit["Fit Imputer + StandardScaler on X_train ONLY"]
    Fit --> T1["Transform X_train -> Train Class-Weighted GD"]
    Fit --> T2["Transform X_val -> Tune Decision Threshold"]
    Fit --> T3["Transform X_test -> Single Final Audit"]
```

```step-through
{
  "title": "Why Pre-Split Scaling Fails the Perturbation Invariance Test",
  "steps": [
    {
      "label": "1. Leaky Pre-Split Pipeline",
      "state": "mu = mean(concat(X_train, X_val)); X_train_s = (X_train - mu) / std",
      "note": "Validation rows directly alter mu and std, shifting every training feature and weight update."
    },
    {
      "label": "2. Sentinel Perturbation Injected",
      "state": "Set X_val[0, 0] = 1e8; re-run training pipeline",
      "note": "In the leaky pipeline, mu and learned weights w change dramatically—mathematically proving validation data leaked into training."
    },
    {
      "label": "3. Leak-Free Train-Only Pipeline",
      "state": "scaler.fit(X_train); X_train_s = scaler.transform(X_train); X_val_s = scaler.transform(X_val)",
      "note": "Now injecting 1e8 into X_val leaves scaler.mean_, scaler.std_, and trained model weights w bit-for-bit identical."
    },
    {
      "label": "4. Honest Metrics & Sanity Report",
      "state": "metrics.json -> { val_f1, val_loss, baseline_beat, split_meta: { scaler_fit_on_train_only: true, no_target_leakage: true } }",
      "note": "Both offline graders and LearnForge's /api/labs/ml-report gate verify realistic thresholds and anti-leakage guarantees."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Class-weighted binary cross-entropy + validation threshold tuning** preserves calibrated probability rankings without inventing synthetic rows; prefer it over naive random oversampling before splitting (which duplicates validation rows into training and causes massive leakage!).
- **Temporal splits** are non-negotiable for forecasting, churn, and fraud detection, even when validation metrics look lower than random k-fold CV—the lower number is the *honest* number.
- **Do NOT use accuracy** as a pass/fail metric whenever minority class prevalence drops below ~30%; optimize PR-AUC/F1 aligned to asymmetric false-positive vs false-negative business costs.

## 4. Production Anti-Patterns
1. **Calling `fit_transform` on validation/test sets:**
   ```python
   # Bad: recomputes mean/std on validation rows, shifting the feature coordinate system
   X_train_s = scaler.fit_transform(X_train)
   X_val_s = scaler.fit_transform(X_val)

   # Good: fit strictly on X_train, transform X_val with frozen stats
   X_train_s = scaler.fit_transform(X_train)
   X_val_s = scaler.transform(X_val)
   ```
2. **Tuning the classification threshold on `y_test`:**
   ```python
   # Bad: leaks test labels into threshold choice, overstating test F1
   best_t = max(thresholds, key=lambda t: f1_score(y_test, probs_test >= t))

   # Good: pick best_t on validation only, then apply frozen best_t to test once
   best_t = max(thresholds, key=lambda t: f1_score(y_val, probs_val >= t))
   test_f1 = f1_score(y_test, probs_test >= best_t)
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why fitting a StandardScaler or missing-value imputer on the full dataset before splitting inflates validation metrics, and why 98% accuracy can still describe a useless fraud model.
