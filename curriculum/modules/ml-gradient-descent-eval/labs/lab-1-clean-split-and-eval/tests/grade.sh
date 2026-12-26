#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TARGET_FILE="${SUBMISSION_DIR}/pipeline.py"

if [[ ! -f "${TARGET_FILE}" ]]; then
  echo "FAIL: pipeline.py not found in ${SUBMISSION_DIR}"
  exit 1
fi

PYTHON_BIN="$(command -v python3 || command -v python)"
"${PYTHON_BIN}" - "${SUBMISSION_DIR}" <<'EOF'
import importlib.util
import json
import sys
import tempfile
from pathlib import Path
import numpy as np

sub_dir = Path(sys.argv[1]).resolve()
spec = importlib.util.spec_from_file_location("pipeline", sub_dir / "pipeline.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

# 1. Negative test: calling transform() before fit() must raise RuntimeError or ValueError
unfit = mod.TrainOnlyStandardScaler()
raised = False
try:
    unfit.transform(np.ones((4, 2)))
except (RuntimeError, ValueError):
    raised = True
assert raised, "TrainOnlyStandardScaler.transform() before fit() must raise RuntimeError or ValueError"

# 2. Negative zero-variance feature test: constant column must not produce NaN/inf
const_X = np.array([[5.0, 1.0], [5.0, 3.0], [5.0, 5.0]])
sc_const = mod.TrainOnlyStandardScaler().fit(const_X)
out_const = sc_const.transform(const_X)
assert np.all(np.isfinite(out_const)), f"Constant feature produced non-finite values: {out_const}"

# 3. Active Anti-Leakage Sentinel Test: perturbing X_val with 1e8 MUST NOT alter scaler stats or learned weights
X, y = mod.make_ill_conditioned_dataset(seed=101, n_samples=1200)
X_train, y_train = X[:960], y[:960]
X_val_clean, y_val = X[960:].copy(), y[960:].copy()
X_val_poison = X_val_clean.copy()
X_val_poison[0, :] = 1e8

res_clean = mod.fit_and_evaluate(X_train, y_train, X_val_clean, y_val)
res_poison = mod.fit_and_evaluate(X_train, y_train, X_val_poison, y_val)

assert np.allclose(res_clean["scaler"].mean_, res_poison["scaler"].mean_, atol=0.0, rtol=0.0), \
    "DATA LEAKAGE DETECTED: scaler.mean_ changed when X_val was perturbed!"
assert np.allclose(res_clean["scaler"].std_, res_poison["scaler"].std_, atol=0.0, rtol=0.0), \
    "DATA LEAKAGE DETECTED: scaler.std_ changed when X_val was perturbed!"
assert np.allclose(res_clean["weights"], res_poison["weights"], atol=1e-12), \
    "DATA LEAKAGE DETECTED: learned weights changed when X_val was perturbed!"

# 4. Metric thresholds & metrics.json contract
with tempfile.TemporaryDirectory() as tmpdir:
    out_path = Path(tmpdir) / "metrics.json"
    report = mod.run_benchmark(str(out_path))
    assert out_path.is_file(), "metrics.json not created"
    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert loaded["module_id"] == "ml-gradient-descent-eval"
    assert loaded["unit_id"] == "lab-1-clean-split-and-eval"
    m = loaded["metrics"]
    assert m["val_f1"] >= 0.82, f"val_f1 {m['val_f1']} < 0.82"
    assert m["val_loss"] <= 0.42, f"val_loss {m['val_loss']} > 0.42"
    assert m["baseline_beat"] >= 0.15, f"baseline_beat {m['baseline_beat']} < 0.15"
    sm = loaded["split_meta"]
    assert sm["train_rows"] >= sm["val_rows"] > 0
    assert sm["scaler_fit_on_train_only"] is True
    assert sm["no_target_leakage"] is True

print("PASS: lab-1-clean-split-and-eval passed anti-leakage perturbation, edge, and threshold checks.")
EOF
