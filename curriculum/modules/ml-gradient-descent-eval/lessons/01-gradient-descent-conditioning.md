# Loss Surfaces, Feature Conditioning & Numerical Stability in Gradient Descent

## 1. The Real-World Problem
A team built a custom binary classifier in NumPy using raw CRM features (`account_age_days` in `[1, 365]` and `annual_spend_cents` in `[0, 50_000_000]`). With learning rate `lr = 0.05`, the loss exploded to `inf` and `NaN` by step 4. Lowering `lr` to `1e-12` stopped the overflow, but after 10,000 epochs the weights along `account_age_days` had barely moved and the model underperformed a constant coin flip.

## 2. How It Works Under the Hood
Binary logistic regression predicts probabilities $\hat{p} = \sigma(Xw + b)$ and minimizes L2-regularized binary cross-entropy (BCE):
- **Numerically stable sigmoid:** Naive `1 / (1 + np.exp(-z))` overflows IEEE-754 `float64` when $z < -709$. Evaluating piecewise (`z >= 0` uses `1 / (1 + exp(-z))`; `z < 0` uses `exp(z) / (1 + exp(z))`) keeps all intermediates in `[0, 1]` with zero overflow.
- **Analytic gradients:** The gradient of BCE + $\frac{\lambda}{2n}\|w\|^2$ with respect to $w$ and $b$ is:
  - $\nabla_w L = \frac{1}{n} X^T (\hat{p} - y) + \frac{\lambda}{n} w$
  - $\nabla_b L = \frac{1}{n} \sum_i (\hat{p}_i - y_i)$
- **Feature conditioning:** The curvature (Hessian eigenvalues) of the loss surface scales with feature variance. When one feature has $10^5\times$ larger scale than another, the loss contours stretch into an extreme canyon. A single global learning rate is simultaneously **too large** across the steep canyon walls (causing zig-zag divergence) and **too small** along the flat valley floor (causing stalled convergence). Standardizing each feature to zero mean and unit variance (using training-split stats ONLY) turns the canyon into a nearly spherical bowl where gradient descent steps directly toward the optimum.

```mermaid
flowchart LR
    X["Standardized X_train"] --> Logits["z = X @ w + b"]
    Logits --> Sig["Stable Sigmoid p = sigma(z)"]
    Sig --> Loss["Clipped BCE + L2 Loss"]
    Sig --> Grad["grad_w = X.T @ (p - y) / n + (l2/n)*w"]
    Grad --> Update["w <- w - lr * grad_w; b <- b - lr * grad_b"]
    Update -->|"Next Epoch"| Logits
```

```step-through
{
  "title": "One Vectorized Gradient Descent Iteration on Standardized Features",
  "steps": [
    {
      "label": "1. Forward Logits & Stable Sigmoid",
      "state": "z = X @ w + b (shape: [n]); p = stable_sigmoid(z) in (0, 1)",
      "note": "Piecewise sigmoid avoids exp(1000) overflow even when an outlier produces huge negative logits."
    },
    {
      "label": "2. Regularized Loss Monitoring",
      "state": "p_clip = np.clip(p, 1e-12, 1 - 1e-12); loss = -mean(y*log(p_clip) + (1-y)*log(1-p_clip)) + (l2/(2*n))*sum(w**2)",
      "note": "Clipping probabilities strictly inside (0, 1) prevents log(0) -> -inf while preserving exact gradients."
    },
    {
      "label": "3. Backward Vectorized Gradients",
      "state": "grad_w = (X.T @ (p - y)) / n + (l2 / n) * w; grad_b = mean(p - y)",
      "note": "Notice bias b is NOT L2-regularized—penalizing b biases the base-rate probability on imbalanced datasets."
    },
    {
      "label": "4. Finite-Difference Verification",
      "state": "max(|grad_w - (L(w + eps) - L(w - eps)) / (2 * eps)|) < 1e-5",
      "note": "Before trusting any custom gradient implementation, verify it numerically against central finite differences."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Full-batch gradient descent** gives deterministic, smooth monotonic loss decay on convex problems (up to ~100k rows in RAM), making debugging easy.
- **Do NOT use full-batch GD** when datasets exceed memory or contain millions of rows—switch to mini-batch SGD/Adam so every step updates parameters after scanning a small batch.
- **Standardization** is vital for gradient-based linear models, SVMs, and neural networks, whereas axis-aligned decision trees (XGBoost/Random Forest) are invariant to monotonic feature scaling.

## 4. Production Anti-Patterns
1. **Unprotected `np.exp(-z)` and `np.log(p)` producing silent `NaN` weights:**
   ```python
   # Bad: exp(-(-1000)) overflows to inf; log(0.0) produces -inf -> NaN
   p = 1.0 / (1.0 + np.exp(-z))
   loss = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

   # Good: piecewise stable sigmoid + probability clipping
   p = np.where(z >= 0, 1.0 / (1.0 + np.exp(-np.clip(z, -500, 500))), np.exp(np.clip(z, -500, 500)) / (1.0 + np.exp(np.clip(z, -500, 500))))
   p_safe = np.clip(p, 1e-12, 1.0 - 1e-12)
   ```
2. **Regularizing the intercept `b` alongside weights `w`:**
   ```python
   # Bad: shrinks intercept toward 0, pushing predicted probabilities toward 0.5 on 95:5 imbalanced data
   grad_b = np.mean(p - y) + (l2_lambda / n) * b

   # Good: apply L2 penalty only to feature weights w
   grad_b = np.mean(p - y)
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why unscaled features with wildly different magnitudes (such as age 18-80 vs annual revenue 0-5,000,000) cause gradient descent to zig-zag or diverge unless the learning rate is tiny.
