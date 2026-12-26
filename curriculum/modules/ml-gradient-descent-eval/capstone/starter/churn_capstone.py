import json
from pathlib import Path
import numpy as np

FEATURE_COLUMNS = [
    "monthly_active_days",
    "support_tickets_30d",
    "billing_failures_90d",
    "tenure_months",
    "cancellation_reason_code",  # POST-EVENT TARGET PROXY — MUST EXCLUDE
]
LEAKY_COL_IDX = 4


def generate_temporal_churn_dataset(seed=505, n_samples=2400):
    rng = np.random.default_rng(seed)
    event_month = rng.integers(1, 13, size=n_samples)
    active_days = rng.uniform(0.0, 30.0, size=n_samples)
    tickets = rng.poisson(1.4, size=n_samples).astype(np.float64)
    billing_fails = rng.poisson(0.6, size=n_samples).astype(np.float64)
    tenure = rng.uniform(1.0, 48.0, size=n_samples)

    # Slight realistic temporal drift across months + strong behavioral churn signal (~16% churn)
    logits = (
        -0.26 * (active_days - 14.0)
        + 1.05 * (tickets - 1.4)
        + 1.80 * (billing_fails - 0.6)
        - 0.05 * (tenure - 20.0)
        + 0.03 * (event_month - 6.0)
        - 2.7
        + rng.normal(0.0, 0.72, size=n_samples)
    )
    y = (logits > 0.0).astype(np.float64)

    # Post-event leakage column recorded only after churn
    cancellation_reason_code = np.where(
        y == 1.0,
        rng.uniform(40.0, 50.0, size=n_samples),
        rng.uniform(0.0, 1.0, size=n_samples),
    )

    X = np.column_stack([active_days, tickets, billing_fails, tenure, cancellation_reason_code])
    for col in range(4):
        mask = rng.random(n_samples) < 0.05
        X[mask, col] = np.nan

    return {"X": X, "y": y, "event_month": event_month}


def compute_roc_auc(y_true, y_score):
    """Pure NumPy ROC-AUC via Mann-Whitney U rank statistic."""
    y_true = np.asarray(y_true, dtype=np.int64)
    y_score = np.asarray(y_score, dtype=np.float64)
    n_pos = int(np.sum(y_true == 1))
    n_neg = int(np.sum(y_true == 0))
    if n_pos == 0 or n_neg == 0:
        return 0.5
    order = np.argsort(y_score)
    ranks = np.empty_like(order, dtype=np.float64)
    ranks[order] = np.arange(1, len(y_score) + 1, dtype=np.float64)
    pos_rank_sum = float(np.sum(ranks[y_true == 1]))
    return (pos_rank_sum - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)


def run_churn_pipeline(dataset=None, output_path="metrics.json"):
    """
    TODO: Implement chronological temporal split (months 1..9 train, 10..12 val),
    drop LEAKY_COL_IDX, fit train-only median imputer & standard scaler, train
    class-weighted L2 logistic regression in NumPy, tune threshold on val split,
    compute val_f1, roc_auc, val_loss, baseline_beat, write metrics.json, and return
    dict(train_months, val_months, medians, mean, std, weights, bias, threshold, predict_proba, report).
    """
    if dataset is None:
        dataset = generate_temporal_churn_dataset(seed=505)
    raise NotImplementedError("Implement run_churn_pipeline")


if __name__ == "__main__":
    result = run_churn_pipeline()
    print(json.dumps(result["report"], indent=2))
