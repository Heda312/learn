#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TARGET_FILE="${SUBMISSION_DIR}/gd_numpy.py"

if [[ ! -f "${TARGET_FILE}" ]]; then
  echo "FAIL: gd_numpy.py not found in ${SUBMISSION_DIR}"
  exit 1
fi

PYTHON_BIN="$(command -v python3 || command -v python)"
"${PYTHON_BIN}" - "${SUBMISSION_DIR}" <<'EOF'
import importlib.util
import json
import sys
import tempfile
import warnings
from pathlib import Path
import numpy as np

sub_dir = Path(sys.argv[1]).resolve()
spec = importlib.util.spec_from_file_location("gd_numpy", sub_dir / "gd_numpy.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

# 1. Negative numerical stability test: extreme logits must not overflow or produce NaN
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    extreme = mod.sigmoid(np.array([-1000.0, -50.0, 0.0, 50.0, 1000.0]))
assert np.all(np.isfinite(extreme)), f"sigmoid produced non-finite values: {extreme}"
assert np.allclose(extreme[0], 0.0, atol=1e-12) and np.allclose(extreme[2], 0.5, atol=1e-12) and np.allclose(extreme[-1], 1.0, atol=1e-12)
overflow_warns = [w for w in caught if issubclass(w.category, RuntimeWarning)]
assert len(overflow_warns) == 0, f"sigmoid emitted RuntimeWarning on extreme logits: {overflow_warns}"

# 2. Central finite-difference gradient check (proves analytic grad_w & grad_b including L2 on w ONLY)
rng = np.random.default_rng(7)
X_fd = rng.normal(size=(30, 5))
y_fd = rng.integers(0, 2, size=30).astype(np.float64)
w_fd = rng.normal(scale=0.5, size=5)
b_fd = 0.25
l2 = 0.3
grad_w, grad_b = mod.compute_gradients(X_fd, y_fd, w_fd, b_fd, l2_lambda=l2)

eps = 1e-6
num_grad_w = np.zeros_like(w_fd)
for j in range(len(w_fd)):
    w_plus, w_minus = w_fd.copy(), w_fd.copy()
    w_plus[j] += eps
    w_minus[j] -= eps
    l_plus = mod.binary_cross_entropy(y_fd, mod.sigmoid(X_fd @ w_plus + b_fd), l2_lambda=l2, weights=w_plus)
    l_minus = mod.binary_cross_entropy(y_fd, mod.sigmoid(X_fd @ w_minus + b_fd), l2_lambda=l2, weights=w_minus)
    num_grad_w[j] = (l_plus - l_minus) / (2 * eps)

l_bp = mod.binary_cross_entropy(y_fd, mod.sigmoid(X_fd @ w_fd + (b_fd + eps)), l2_lambda=l2, weights=w_fd)
l_bm = mod.binary_cross_entropy(y_fd, mod.sigmoid(X_fd @ w_fd + (b_fd - eps)), l2_lambda=l2, weights=w_fd)
num_grad_b = (l_bp - l_bm) / (2 * eps)

assert np.max(np.abs(grad_w - num_grad_w)) < 1e-5, f"grad_w mismatch: analytic={grad_w} numeric={num_grad_w}"
assert abs(float(grad_b) - num_grad_b) < 1e-5, f"grad_b mismatch (did you accidentally L2-regularize bias?): {grad_b} vs {num_grad_b}"

# 3. Negative input validation tests
for bad_call in [
    lambda: mod.fit_logistic_gd(X_fd, y_fd, lr=-0.1, epochs=10),
    lambda: mod.fit_logistic_gd(X_fd, y_fd[:5], lr=0.1, epochs=10),
    lambda: mod.compute_gradients(X_fd, y_fd[:3], w_fd, b_fd),
]:
    raised = False
    try:
        bad_call()
    except ValueError:
        raised = True
    assert raised, "Expected ValueError on invalid lr or mismatched X/y shapes"

# 4. Convergence & ml_thresholds check + metrics.json contract
with tempfile.TemporaryDirectory() as tmpdir:
    out_path = Path(tmpdir) / "metrics.json"
    report = mod.evaluate_and_write_report(str(out_path))
    assert out_path.is_file(), "metrics.json was not written"
    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert loaded["module_id"] == "ml-gradient-descent-eval"
    assert loaded["unit_id"] == "lab-0-numpy-gd-from-scratch"
    assert loaded["metrics"]["val_loss"] <= 0.35, f"val_loss too high: {loaded['metrics']['val_loss']}"
    assert loaded["metrics"]["val_f1"] >= 0.85, f"val_f1 too low: {loaded['metrics']['val_f1']}"
    assert loaded["split_meta"]["scaler_fit_on_train_only"] is True
    assert loaded["split_meta"]["no_target_leakage"] is True

print("PASS: lab-0-numpy-gd-from-scratch passed gradient, numerical stability, validation, and threshold checks.")
EOF
