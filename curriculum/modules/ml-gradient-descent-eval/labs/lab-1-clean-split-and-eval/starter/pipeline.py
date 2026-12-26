import json
from pathlib import Path
import numpy as np


class TrainOnlyStandardScaler:
    """Standardizes features using mean and std learned strictly from X_train."""

    def __init__(self):
        self.mean_ = None
        self.std_ = None

    def fit(self, X_train):
        # TODO: compute mean_ and std_ strictly on X_train (guard std == 0 -> 1.0)
        raise NotImplementedError("Implement TrainOnlyStandardScaler.fit")

    def transform(self, X):
        # TODO: raise RuntimeError if not fit yet; return (X - self.mean_) / self.std_
        raise NotImplementedError("Implement TrainOnlyStandardScaler.transform")

    def fit_transform(self, X_train):
        return self.fit(X_train).transform(X_train)


def make_ill_conditioned_dataset(seed=101, n_samples=1200):
    rng = np.random.default_rng(seed)
    age = rng.uniform(18.0, 75.0, size=n_samples)
    annual_spend = rng.uniform(5_000.0, 2_500_000.0, size=n_samples)
    sessions = rng.uniform(1.0, 120.0, size=n_samples)
    tickets = rng.uniform(0.0, 12.0, size=n_samples)
    X = np.column_stack([age, annual_spend, sessions, tickets])

    z = (
        -0.04 * (age - 42.0)
        + 1.8e-6 * (annual_spend - 1_100_000.0)
        + 0.035 * (sessions - 55.0)
        - 0.35 * (tickets - 4.0)
        + rng.normal(0.0, 0.55, size=n_samples)
    )
    y = (z > 0.3).astype(np.float64)
    return X, y


def fit_and_evaluate(X_train, y_train, X_val, y_val, lr=0.25, epochs=500, l2_lambda=0.01):
    # TODO: Fit TrainOnlyStandardScaler on X_train ONLY, train GD logistic regression,
    # tune decision threshold on X_val, compute val_f1, val_loss, and baseline_beat.
    raise NotImplementedError("Implement fit_and_evaluate")


def run_benchmark(output_path="metrics.json"):
    X, y = make_ill_conditioned_dataset(seed=101, n_samples=1200)
    split = 960
    X_train, y_train = X[:split], y[:split]
    X_val, y_val = X[split:], y[split:]

    result = fit_and_evaluate(X_train, y_train, X_val, y_val)
    report = {
        "module_id": "ml-gradient-descent-eval",
        "unit_id": "lab-1-clean-split-and-eval",
        "metrics": result["metrics"],
        "split_meta": {
            "train_rows": int(len(X_train)),
            "val_rows": int(len(X_val)),
            "scaler_fit_on_train_only": True,
            "no_target_leakage": True,
        },
    }
    Path(output_path).write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    print(json.dumps(run_benchmark(), indent=2))
