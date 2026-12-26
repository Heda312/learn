import json
from pathlib import Path
import numpy as np


def sigmoid(z):
    """Numerically stable sigmoid supporting scalars and numpy arrays."""
    # TODO: Implement piecewise stable sigmoid (no overflow on z = -1000 or +1000)
    raise NotImplementedError("Implement sigmoid(z)")


def binary_cross_entropy(y_true, y_prob, l2_lambda=0.0, weights=None):
    """Compute clipped binary cross-entropy loss plus optional L2 weight penalty."""
    # TODO: Implement BCE + (l2_lambda / (2 * n)) * sum(weights ** 2)
    raise NotImplementedError("Implement binary_cross_entropy")


def compute_gradients(X, y_true, weights, bias, l2_lambda=0.0):
    """Return analytic (grad_w, grad_b) for L2-regularized binary cross-entropy."""
    # TODO: Validate shapes and compute analytic gradients (do NOT L2-regularize bias)
    raise NotImplementedError("Implement compute_gradients")


def fit_logistic_gd(X_train, y_train, lr=0.2, epochs=400, l2_lambda=0.01):
    """Train binary logistic regression via full-batch gradient descent."""
    # TODO: Validate lr > 0, epochs > 0, shapes; run GD loop and return dict(weights, bias, loss_history)
    raise NotImplementedError("Implement fit_logistic_gd")


def make_synthetic_dataset(seed=42, n_samples=1000):
    rng = np.random.default_rng(seed)
    X = rng.normal(0.0, 1.0, size=(n_samples, 4))
    true_w = np.array([1.6, -1.2, 0.9, -0.7])
    logits = X @ true_w + 0.15 + rng.normal(0.0, 0.5, size=n_samples)
    y = (logits > 0.0).astype(np.float64)
    return X, y


def evaluate_and_write_report(output_path="metrics.json"):
    X, y = make_synthetic_dataset(seed=42, n_samples=1000)
    split = 800
    X_train, y_train = X[:split], y[:split]
    X_val, y_val = X[split:], y[split:]

    model = fit_logistic_gd(X_train, y_train, lr=0.25, epochs=500, l2_lambda=0.01)
    val_probs = sigmoid(X_val @ model["weights"] + model["bias"])
    val_loss = float(binary_cross_entropy(y_val, val_probs))
    preds = (val_probs >= 0.5).astype(np.int64)
    tp = int(np.sum((preds == 1) & (y_val == 1)))
    fp = int(np.sum((preds == 1) & (y_val == 0)))
    fn = int(np.sum((preds == 0) & (y_val == 1)))
    val_f1 = float((2 * tp) / max(1, 2 * tp + fp + fn))

    report = {
        "module_id": "ml-gradient-descent-eval",
        "unit_id": "lab-0-numpy-gd-from-scratch",
        "metrics": {
            "val_loss": round(val_loss, 4),
            "val_f1": round(val_f1, 4),
        },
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
    print(json.dumps(evaluate_and_write_report(), indent=2))
