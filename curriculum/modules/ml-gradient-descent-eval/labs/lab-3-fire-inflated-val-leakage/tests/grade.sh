#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TARGET_FILE="${SUBMISSION_DIR}/broken_pipeline.py"

if [[ ! -f "${TARGET_FILE}" ]]; then
  echo "FAIL: broken_pipeline.py not found in ${SUBMISSION_DIR}"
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
spec = importlib.util.spec_from_file_location("broken_pipeline", sub_dir / "broken_pipeline.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

with tempfile.TemporaryDirectory() as tmpdir:
    out_path = Path(tmpdir) / "metrics.json"
    data = mod.generate_customer_sessions(seed=303)
    res = mod.run_fixed_pipeline(data=data, output_path=str(out_path))

    # 1. Negative group-leakage check: zero overlapping customer_ids between train and val
    train_cids = set(np.asarray(res["train_customer_ids"]).tolist())
    val_cids = set(np.asarray(res["val_customer_ids"]).tolist())
    overlap = train_cids.intersection(val_cids)
    assert len(overlap) == 0, f"GROUP LEAKAGE DETECTED: {len(overlap)} customer_ids overlap across train and val!"
    assert len(train_cids) > len(val_cids) > 0, "Invalid group split sizes"

    # 2. Negative pre-split scaling sentinel: perturbing all val customer rows MUST NOT alter scaler_mean/std/weights
    data_poison = {
        "X": data["X"].copy(),
        "y": data["y"].copy(),
        "customer_ids": data["customer_ids"].copy(),
    }
    val_mask = np.isin(data_poison["customer_ids"], list(val_cids))
    data_poison["X"][val_mask, 0] += 1e7
    res_poison = mod.run_fixed_pipeline(data=data_poison, output_path=None)

    assert np.allclose(res["scaler_mean"], res_poison["scaler_mean"], atol=0.0, rtol=0.0), \
        "PRE-SPLIT SCALING LEAKAGE: scaler_mean shifted when validation rows were perturbed!"
    assert np.allclose(res["scaler_std"], res_poison["scaler_std"], atol=0.0, rtol=0.0), \
        "PRE-SPLIT SCALING LEAKAGE: scaler_std shifted when validation rows were perturbed!"
    assert np.allclose(res["weights"], res_poison["weights"], atol=1e-12), \
        "PRE-SPLIT LEAKAGE: trained weights changed when validation rows were perturbed!"

    # 3. Unseen shadow cohort generalization check (kills inflated offline scores that collapse in prod)
    shadow = mod.generate_customer_sessions(seed=999, n_customers=120, sessions_per_customer=5)
    shadow_probs = res["predict_proba"](shadow["X"])
    shadow_preds = (shadow_probs >= res["threshold"]).astype(np.int64)
    shadow_f1 = mod.f1_score_binary(shadow["y"], shadow_preds)

    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    val_f1 = loaded["metrics"]["val_f1"]
    val_loss = loaded["metrics"]["val_loss"]

    assert 0.75 <= val_f1 <= 0.93, f"val_f1 {val_f1} outside honest range [0.75, 0.93]"
    assert val_loss <= 0.48, f"val_loss {val_loss} > 0.48"
    assert abs(val_f1 - shadow_f1) <= 0.08, \
        f"GENERALIZATION GAP: offline val_f1={val_f1:.4f} vs unseen shadow_f1={shadow_f1:.4f} (gap > 0.08)"
    assert shadow_f1 >= 0.74, f"Unseen shadow cohort F1 too low: {shadow_f1:.4f}"

    sm = loaded["split_meta"]
    assert sm["scaler_fit_on_train_only"] is True
    assert sm["no_target_leakage"] is True
    assert sm["train_rows"] >= sm["val_rows"] > 0

print("PASS: lab-3-fire-inflated-val-leakage resolved group, scaling, and target-encoding leakage.")
EOF
