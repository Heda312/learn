#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TARGET_FILE="${SUBMISSION_DIR}/messy_pipeline.py"

if [[ ! -f "${TARGET_FILE}" ]]; then
  echo "FAIL: messy_pipeline.py not found in ${SUBMISSION_DIR}"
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
spec = importlib.util.spec_from_file_location("messy_pipeline", sub_dir / "messy_pipeline.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

X, y = mod.generate_messy_fraud_dataset(seed=202, n_samples=2400)
X_train, y_train = X[:1800], y[:1800]
X_val, y_val = X[1800:].copy(), y[1800:].copy()

# 1. Active Anti-Leakage Sentinel #1: Perturbing X_val with NaNs and 1e7 outliers MUST NOT alter train medians/means/weights
X_val_poison = X_val.copy()
X_val_poison[0, 0] = 1e7
X_val_poison[1, 1] = np.nan

m_clean = mod.LeakFreeFraudModel()
m_clean.fit(X_train, y_train, X_val, y_val)

m_poison = mod.LeakFreeFraudModel()
m_poison.fit(X_train, y_train, X_val_poison, y_val)

assert np.allclose(m_clean.medians_, m_poison.medians_, atol=0.0, rtol=0.0), "LEAKAGE: medians_ changed when X_val changed!"
assert np.allclose(m_clean.mean_, m_poison.mean_, atol=0.0, rtol=0.0), "LEAKAGE: mean_ changed when X_val changed!"
assert np.allclose(m_clean.weights_, m_poison.weights_, atol=1e-12), "LEAKAGE: weights_ changed when X_val changed!"

# 2. Active Anti-Leakage Sentinel #2: Zeroing/randomizing chargeback_settlement_code at inference must NOT change predictions!
probs_orig = m_clean.predict_proba(X_val)
X_val_zero_leak = X_val.copy()
X_val_zero_leak[:, mod.LEAKY_COL_IDX] = 0.0
probs_zero = m_clean.predict_proba(X_val_zero_leak)
assert np.all(np.isfinite(probs_orig)) and np.all(np.isfinite(probs_zero)), "Predictions contained NaN/inf on missing values"
assert np.allclose(probs_orig, probs_zero, atol=1e-12), \
    "TARGET LEAKAGE DETECTED: Predictions changed when post-event column chargeback_settlement_code was zeroed!"

# 3. Metric thresholds & metrics.json contract
with tempfile.TemporaryDirectory() as tmpdir:
    out_path = Path(tmpdir) / "metrics.json"
    _, report = mod.train_and_report(str(out_path))
    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert loaded["module_id"] == "ml-gradient-descent-eval"
    assert loaded["unit_id"] == "lab-2-messy-imbalance-leakage-trap"
    m = loaded["metrics"]
    assert 0.72 <= m["val_f1"] <= 0.96, f"val_f1 {m['val_f1']} outside honest range [0.72, 0.96]"
    assert m["precision"] >= 0.65, f"precision {m['precision']} < 0.65"
    assert m["recall"] >= 0.65, f"recall {m['recall']} < 0.65"
    assert m["baseline_beat"] >= 0.35, f"baseline_beat {m['baseline_beat']} < 0.35"
    assert loaded["split_meta"]["scaler_fit_on_train_only"] is True
    assert loaded["split_meta"]["no_target_leakage"] is True

print("PASS: lab-2-messy-imbalance-leakage-trap passed imbalance, imputation, target-leakage, and threshold checks.")
EOF
