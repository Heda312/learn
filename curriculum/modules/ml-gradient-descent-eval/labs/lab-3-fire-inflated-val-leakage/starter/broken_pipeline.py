import json
from pathlib import Path
import numpy as np


def generate_customer_sessions(seed=303, n_customers=300, sessions_per_customer=5):
    """Generate multi-session tabular data where each customer has 5 rows."""
    rng = np.random.default_rng(seed)
    n_rows = n_customers * sessions_per_customer
    customer_ids = np.repeat(np.arange(n_customers), sessions_per_customer)

    # Customer-level risk propensity + per-session behavioral signals
    cust_latent = rng.normal(0.0, 0.7, size=n_customers)[customer_ids]
    latency_ms = rng.normal(220.0, 65.0, size=n_rows)
    error_rate = np.clip(rng.normal(0.08, 0.05, size=n_rows), 0.0, 1.0)
    usage_drop = rng.normal(0.0, 1.0, size=n_rows)
    support_escalations = rng.poisson(1.5, size=n_rows).astype(np.float64)

    logits = (
        0.018 * (latency_ms - 220.0)
        + 18.0 * (error_rate - 0.08)
        + 1.25 * usage_drop
        + 0.65 * (support_escalations - 1.5)
        + cust_latent
        - 0.35
        + rng.normal(0.0, 0.65, size=n_rows)
    )
    y = (logits > 0.0).astype(np.float64)
    X = np.column_stack([latency_ms, error_rate, usage_drop, support_escalations])
    return {"X": X, "y": y, "customer_ids": customer_ids}


def sigmoid(z):
    z = np.clip(z, -500.0, 500.0)
    return 1.0 / (1.0 + np.exp(-z))


def f1_score_binary(y_true, y_pred):
    tp = int(np.sum((y_pred == 1) & (y_true == 1)))
    fp = int(np.sum((y_pred == 1) & (y_true == 0)))
    fn = int(np.sum((y_pred == 0) & (y_true == 1)))
    return float((2 * tp) / max(1, 2 * tp + fp + fn))


def run_fixed_pipeline(data=None, output_path="metrics.json"):
    """
    INTENTIONALLY BROKEN PIPELINE WITH 3 SILENT LEAKAGE BUGS.
    Diagnose with incident.log and fix so:
      1. Train/val split groups strictly by customer_ids (zero customer overlap).
      2. No customer_target_rate target encoding leak from validation labels.
      3. StandardScaler fits strictly on X_train ONLY (never pre-split).
      4. Returns dict with keys: train_customer_ids, val_customer_ids, scaler_mean, scaler_std,
         weights, bias, threshold, predict_proba, report.
    """
    if data is None:
        data = generate_customer_sessions(seed=303)

    X = data["X"].copy()
    y = data["y"].copy()
    customer_ids = data["customer_ids"].copy()

    # BUG 1: Target encoding computed on FULL dataset before splitting!
    target_rate = np.zeros(len(y))
    for cid in np.unique(customer_ids):
        mask = customer_ids == cid
        target_rate[mask] = y[mask].mean()
    X_full = np.column_stack([X, target_rate])

    # BUG 2: Scaling fit on FULL dataset before splitting!
    mean_all = X_full.mean(axis=0)
    std_all = np.where(X_full.std(axis=0) == 0, 1.0, X_full.std(axis=0))
    X_scaled = (X_full - mean_all) / std_all

    # BUG 3: Random row split leaks identical customer_ids across train and val!
    rng = np.random.default_rng(42)
    perm = rng.permutation(len(y))
    cut = int(0.8 * len(y))
    tr_idx, va_idx = perm[:cut], perm[cut:]

    X_tr, y_tr = X_scaled[tr_idx], y[tr_idx]
    X_va, y_va = X_scaled[va_idx], y[va_idx]

    w = np.zeros(X_tr.shape[1])
    b = 0.0
    for _ in range(400):
        p = sigmoid(X_tr @ w + b)
        w -= 0.2 * ((X_tr.T @ (p - y_tr)) / len(y_tr) + (0.01 / len(y_tr)) * w)
        b -= 0.2 * float(np.mean(p - y_tr))

    val_probs = sigmoid(X_va @ w + b)
    p_safe = np.clip(val_probs, 1e-12, 1.0 - 1e-12)
    val_loss = float(-np.mean(y_va * np.log(p_safe) + (1.0 - y_va) * np.log(1.0 - p_safe)))
    val_f1 = f1_score_binary(y_va, (val_probs >= 0.5).astype(np.int64))

    def predict_proba(X_new):
        # Broken on unseen customers where target_rate is unknown (defaults to 0.5)
        X_new_aug = np.column_stack([X_new, np.full(len(X_new), 0.5)])
        return sigmoid(((X_new_aug - mean_all) / std_all) @ w + b)

    report = {
        "module_id": "ml-gradient-descent-eval",
        "unit_id": "lab-3-fire-inflated-val-leakage",
        "metrics": {
            "val_f1": round(val_f1, 4),
            "val_loss": round(val_loss, 4),
        },
        "split_meta": {
            "train_rows": int(len(X_tr)),
            "val_rows": int(len(X_va)),
            "scaler_fit_on_train_only": False,
            "no_target_leakage": False,
        },
    }
    if output_path is not None:
        Path(output_path).write_text(json.dumps(report, indent=2), encoding="utf-8")

    return {
        "train_customer_ids": customer_ids[tr_idx],
        "val_customer_ids": customer_ids[va_idx],
        "scaler_mean": mean_all,
        "scaler_std": std_all,
        "weights": w,
        "bias": float(b),
        "threshold": 0.5,
        "predict_proba": predict_proba,
        "report": report,
    }


if __name__ == "__main__":
    out = run_fixed_pipeline()
    print(json.dumps(out["report"], indent=2))
