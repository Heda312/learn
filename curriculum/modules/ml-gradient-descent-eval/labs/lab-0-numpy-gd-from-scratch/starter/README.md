# Lab 0 (Under the Hood): Pure NumPy Logistic Regression, Stable BCE Loss & Gradient Descent

Build binary logistic regression optimization from first principles using **pure NumPy** (no `scikit-learn`, PyTorch, or SciPy).

## Requirements (`gd_numpy.py`)
Implement the following functions in `gd_numpy.py`:
1. `sigmoid(z)`:
   - Numerically stable piecewise sigmoid working on floats or NumPy arrays.
   - Must NOT overflow or emit `NaN`/`inf` for extreme logits like `np.array([-1000.0, 0.0, 1000.0])`.
2. `binary_cross_entropy(y_true, y_prob, l2_lambda=0.0, weights=None)`:
   - Computes mean BCE loss (clipping probabilities inside `[1e-12, 1 - 1e-12]`) plus L2 penalty `(l2_lambda / (2 * n)) * np.sum(weights ** 2)` when `weights is not None`.
3. `compute_gradients(X, y_true, weights, bias, l2_lambda=0.0)`:
   - Returns `(grad_w, grad_b)` matching analytic derivatives of L2-regularized BCE (do NOT regularize `bias`).
   - Raise `ValueError` if `X.ndim != 2` or `X.shape[0] != y_true.shape[0]`.
4. `fit_logistic_gd(X_train, y_train, lr=0.2, epochs=400, l2_lambda=0.01)`:
   - Raise `ValueError` if `lr <= 0`, `epochs <= 0`, or shapes mismatch.
   - Initialize `weights = np.zeros(d)`, `bias = 0.0`, run gradient descent, and return `{"weights": w, "bias": float(b), "loss_history": history}`.
5. `evaluate_and_write_report(output_path="metrics.json")`:
   - Runs a deterministic synthetic train/val benchmark, verifies `val_loss <= 0.35` and `val_f1 >= 0.85`, writes `metrics.json` in LearnForge's `POST /api/labs/ml-report` format, and returns the report dict.

You can also open `lab0_gd.ipynb` locally or in Google Colab to visualize loss convergence and submit `metrics.json` to `POST /api/labs/ml-report`.
