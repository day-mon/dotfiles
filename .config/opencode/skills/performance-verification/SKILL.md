---
name: performance-verification
description: Select and verify a performance metric before benchmarking a change or evaluating a speedup. Covers execution time, p95/p99 latency, throughput, resource use, queries, and UI responsiveness.
---

# Performance verification

## Define the experiment

Write the claim before measuring. Use one primary metric per experiment.

> **[Reduce or increase] [metric and unit]** for **[operation, start to finish]**
> under **[inputs and load]** to **[target, if known]** while preserving **[constraints]**.

Use the user's metric and workload. Preserve any additional requirements as
acceptance checks. Ask which trade-off is acceptable if objectives conflict.
Without a numerical target, define success as a meaningful improvement beyond
run-to-run variation. Do not invent a service objective.

Examples:

- **Execution time:** Reduce median elapsed milliseconds from starting an export
  to closing the output file for 60,000 rows. Preserve file contents and peak memory.
- **Tail latency:** Reduce client p99 for `GET /orders` below 200 ms at 100 requests/s.
  Keep the request mix fixed. Do not increase errors or reduce completed throughput.
- **Throughput:** Increase completed jobs per second with four workers. Keep
  queue wait below its existing budget. Count each successful job only once.

## Choose the measurement

Measure at the boundary named in the claim. Use smaller benchmarks to isolate
causes. Only a measurement of the user action supports a claim about that action.

| Goal | Measure | Check alongside it |
| --- | --- | --- |
| Execution time | Elapsed time per completed operation with a monotonic clock. Distinguish wall time from CPU time. | Same output, input size, warm or cold state |
| p95 or p99 latency | The requested percentile of individual request durations at the specified load | Error rate, timeouts, retries, achieved rate |
| Throughput | Successful units per second during a steady interval at a fixed resource budget | Latency budget, backlog growth, dropped work |
| Memory or CPU | Peak resident bytes, retained heap after repeated actions, or CPU time per completed unit, as requested | Same work, elapsed time, garbage collection |
| Database work | Query count or rows read per operation on the actual engine and representative data | Query plan, caller latency, write and storage costs |
| UI responsiveness | Input to next paint or the specified visible result on a fixed device and build | Long tasks, visual correctness, frame drops |

## Run a comparable test

1. Load `benchmark-checklist` before running comparisons. Use isolated local
   targets and synthetic inputs. On macOS, use `sysctl -n hw.logicalcpu` for core count.
2. Prefer the project's harness. Record the revision, runtime, build flags, input
   seed, cache state, warmup, concurrency, and exact command. Change one factor.
3. Profile separately from timed samples. Confirm the operation actually finishes.
   Await asynchronous work, consume results, and verify output against the baseline.
4. Alternate baseline and candidate runs at least five times per side for timing
   claims. Compare the median and range of the same statistic across runs.
   Keep cold starts separate. Investigate unstable runs before drawing conclusions.

### Tail latency

- Define the request population, start and end events, timeout policy, and load model.
  Include queueing and retries when the caller experiences them.
- For a fixed arrival rate, schedule arrivals independently of completions.
  A client that waits for responses can hide stalls by sending less work.
  Report offered and achieved rates, dropped arrivals, failures, and timeouts.
- Calculate each run's percentile from its samples or a suitable histogram.
  Never average percentiles across workers. Merge compatible histograms or raw
  samples first. Report run duration, sample count, and variation between runs.
- Plan enough observations in the tail. At p99, 10,000 observations leave
  roughly 100 in the slowest 1%. This is a planning example, not a guarantee.
  If too few samples, generator saturation, or coarse buckets obscure the result,
  report it as inconclusive. Never substitute a mean, p50, or best run.

## Tool choices

Use the installed tools for the relevant path. Adapt the examples to project
targets. Respect permissions and resource limits. Ask before adding dependencies.
Do not load-test shared services. If the required tool is blocked, report which
measurement is missing and how the parent can obtain it.

- **JavaScript/TypeScript:** Use Tinybench or `vitest bench --run` for a focused
  benchmark. For Node, measure elapsed time with `process.hrtime.bigint()`.
  Use `node --cpu-prof <entry.js>` separately to locate CPU work.
- **Python:** Run `uv run pytest <test_path> --benchmark-only` with pytest-benchmark,
  or `uv run python -m pyperf timeit -s '<setup>' '<operation>'` with pyperf.
  Use `uv run python -m cProfile -s cumulative <entry.py>` to investigate.
- **Rust:** Run `cargo bench --bench <target>` with the project's Criterion
  harness. Pass inputs and results through `std::hint::black_box` where needed.
- **HTTP:** Use `k6 run <local-scenario.js>` with a `constant-arrival-rate`
  scenario for fixed rates. Check dropped iterations. Count requests per iteration.
  Measure the complete client action if the HTTP timing excludes relevant waits.
- **Browser:** Use a local production build and the project's Playwright flow.
  Capture performance entries for the chosen interaction. Use a separate browser
  trace or React Profiler run to explain the result. Render time alone excludes
  network waits and paint.

## Decide and report

Give the primary metric with units, baseline, candidate, absolute change, sample
counts, run variation, and the exact reproduction command. State separately
whether the target and each constraint passed. Name the limiting resource or
the evidence still needed. Include relevant trade-offs and unmeasured effects.

If a helper gets faster but endpoint p99 stays flat, report **no measurable p99
improvement**. If p99 improves from 300 ms to 230 ms against a 200 ms target,
report **improved, target missed**. Do not present either result as a verified fix.
