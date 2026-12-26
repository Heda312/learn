import json
from pathlib import Path
import numpy as np

FEATURE_COLUMNS = [
    "tx_amount_usd",
    "velocity_1h",
    "device_risk_score",
    "account_age_days",
    "chargeback_settlement_code",  # POST-EVENT TARGET PROXY LEAKAGE!
]
LEAKY_COL_IDX = 4


def generate_messy_fraud_dataset(seed=202, n_samples=2400):
    rng = np.random.default_rng(seed)
    tx_amount = rng.uniform(10.0, 2500.0, size=n_samples)
    velocity = rng.poisson(lam=2.0, size=n_samples).astype(np.float64)
    device_risk = rng.uniform(0.0, 1.0, size=n_samples)
    account_age = rng.uniform(1.0, 720.0, size=n_samples)

    # True pre-event fraud signal (~4% positive rate = ~96:4 class imbalance)
    score = (
        0.0022 * (tx_amount - 1200.0)
        + 0.95 * (velocity - 2.0)
        + 6.0 * (device_risk - 0.5)
        - 0.004 * (account_age - 300.0)
        - 5.1
        + rng.normal(0.0, 0.45, size=n_samples)
    )
    y = (score > 0.0).astype(np.float64)

    # Post-event leakage column: almost 1-to-1 with y after settlement
    chargeback_code = np.where(y == 1.0, rng.uniform(90.0, 99.0, size=n_samples), rng.uniform(0.0, 2.0, size=n_samples))

    X = np.column_stack([tx_amount, velocity, device_risk, account_age, chargeback_code])

    # Inject 5% NaN missingness into clean numeric features
    for col in range(4):
        mask = rng.random(n_samples) < 0.05
        X[mask, col] = np.nan

    return X, y


class LeakFreeFraudModel:
    """Train-only imputer + scaler + class-weighted logistic GD excluding leaky columns."""

    def __init__(self):
        self.medians_ = None
        self.mean_ = None
        self.std_ = None
        self.weights_ = None
        self.bias_ = 0.0
        self.threshold_ = 0.5

    def fit(self, X_train, y_train, X_val, y_val):
        # TODO: Drop LEAKY_COL_IDX, fit train-only median imputer & standardizer,
        # train class-weighted GD on X_train, and tune self.threshold_ on X_val.
        raise NotImplementedError("Implement LeakFreeFraudModel.fit")

    def predict_proba(self, X):
        # TODO: Drop LEAKY_COL_IDX, apply frozen train-only imputer & standardizer, return probabilities
        raise NotImplementedError("Implement LeakFreeFraudModel.predict_proba")

    def predict(self, X):
        return (self.predict_proba(X) >= self.threshold_).astype(np.int64)


def train_and_report(output_path="metrics.json"):
    X, y = generate_messy_fraud_dataset(seed=202, n_samples=2400)
    split = 1800
    X_train, y_train = X[:split], y[:split]
    X_val, y_val = X[split:], y[split:]

    model = LeakFreeFraudModel()
    metrics = model.fit(X_train, y_train, X_val, y_val)

    report = {
        "module_id": "ml-gradient-descent-eval",
        "unit_id": "lab-2-messy-imbalance-leakage-trap",
        "metrics": metrics,
        "split_meta": {
            "train_rows": int(len(X_train)),
            "val_rows": int(len(X_val)),
            "scaler_fit_on_train_only": True,
            "no_target_leakage": True,
        },
    }
    Path(output_path).write_text(json.dumps(report, indent=2), encoding="utf-8")
    return model, report


if __name__ == "__main__":
    _, rep = train_and_report()
    print(json.dumps(rep, indent=2))
