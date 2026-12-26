#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TARGET_FILE="${SUBMISSION_DIR}/churn_capstone.py"

if [[ ! -f "${TARGET_FILE}" ]]; then
  echo "FAIL: churn_capstone.py not found in ${SUBMISSION_DIR}"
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
spec = importlib.util.spec_from_file_location("churn_capstone", sub_dir / "churn_capstone.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

with tempfile.TemporaryDirectory() as tmpdir:
    out_path = Path(tmpdir) / "metrics.json"
    ds = mod.generate_temporal_churn_dataset(seed=505)
    res = mod.run_churn_pipeline(dataset=ds, output_path=str(out_path))

    # 1. Negative temporal split check: max(train_months) MUST be strictly < min(val_months)
    train_months = np.asarray(res["train_months"])
    val_months = np.asarray(res["val_months"])
    assert len(train_months) > len(val_months) > 0, "Invalid temporal split row counts"
    assert int(np.max(train_months)) < int(np.min(val_months)), \
        f"TEMPORAL LEAKAGE DETECTED: max(train_month)={np.max(train_months)} >= min(val_month)={np.min(val_months)}"

    # 2. Negative pre-split scaling & imputation sentinel: perturbing val months MUST NOT change medians/mean/std/weights
    ds_poison = {
        "X": ds["X"].copy(),
        "y": ds["y"].copy(),
        "event_month": ds["event_month"].copy(),
    }
    val_mask = ds_poison["event_month"] >= int(np.min(val_months))
    ds_poison["X"][val_mask, 0] = 1e8
    res_poison = mod.run_churn_pipeline(dataset=ds_poison, output_path=None)

    assert np.allclose(res["medians"], res_poison["medians"], atol=0.0, rtol=0.0), "LEAKAGE: medians shifted on val perturbation!"
    assert np.allclose(res["mean"], res_poison["mean"], atol=0.0, rtol=0.0), "LEAKAGE: mean shifted on val perturbation!"
    assert np.allclose(res["std"], res_poison["std"], atol=0.0, rtol=0.0), "LEAKAGE: std shifted on val perturbation!"
    assert np.allclose(res["weights"], res_poison["weights"], atol=1e-12), "LEAKAGE: weights shifted on val perturbation!"

    # 3. Negative target-proxy sentinel: zeroing cancellation_reason_code at inference must NOT alter predictions
    val_X = ds["X"][val_mask].copy()
    val_X_zero = val_X.copy()
    val_X_zero[:, mod.LEAKY_COL_IDX] = 0.0
    p1 = res["predict_proba"](val_X)
    p2 = res["predict_proba"](val_X_zero)
    assert np.all(np.isfinite(p1)) and np.all(np.isfinite(p2)), "Predictions contained NaN/inf"
    assert np.allclose(p1, p2, atol=1e-12), \
        "TARGET LEAKAGE DETECTED: predictions depended on post-event cancellation_reason_code!"

    # 4. Threshold & MlLabReportPayloadSchema contract verification
    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert loaded["module_id"] == "ml-gradient-descent-eval"
    assert loaded["unit_id"] == "capstone-leak-free-churn-pipeline"
    m = loaded["metrics"]
    assert 0.78 <= m["val_f1"] <= 0.95, f"val_f1 {m['val_f1']} outside [0.78, 0.95]"
    assert m["roc_auc"] >= 0.84, f"roc_auc {m['roc_auc']} < 0.84"
    assert m["val_loss"] <= 0.45, f"val_loss {m['val_loss']} > 0.45"
    assert m["baseline_beat"] >= 0.25, f"baseline_beat {m['baseline_beat']} < 0.25"

    sm = loaded["split_meta"]
    assert sm["train_rows"] >= sm["val_rows"] > 0
    assert sm["scaler_fit_on_train_only"] is True
    assert sm["no_target_leakage"] is True

print("PASS: capstone-leak-free-churn-pipeline passed temporal, anti-leakage, calibration, and threshold checks.")
EOF
