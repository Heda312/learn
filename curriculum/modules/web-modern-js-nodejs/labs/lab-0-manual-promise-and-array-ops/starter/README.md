# Lab 0 (Under The Hood): Manual Array Ops & Retry Promise

Before relying on built-in abstractions, build the mechanics yourself in `primitives.mjs`:
1. `myMap(arr, fn)` — returns a new array without mutating `arr` and without calling `Array.prototype.map`.
2. `myFilter(arr, predicate)` — returns a new array of matching items without calling `Array.prototype.filter`.
3. `myReduce(arr, reducer, initialValue)` — folds `arr` into a single value starting from `initialValue` without calling `Array.prototype.reduce`.
4. `sleep(ms)` — returns a Promise resolving after `ms` milliseconds.
5. `retryAsync(taskFn, { retries = 3, delayMs = 10 })` — runs `taskFn()`; if it rejects, retries up to `retries` times waiting `delayMs` between attempts, then resolves with the result or throws the last error.

Run grader: `bash ../tests/grade.sh .`
