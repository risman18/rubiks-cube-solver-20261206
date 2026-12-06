# rubiks-cube-solver-20261206

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/risman18/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/risman18/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A from-scratch Kociemba-style two-phase Rubik's Cube solver, built for the
[make.fun "Build the best Rubik's Cube solver" bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).
One program (`main.ts`, Node 22, standard library only) solves all 10 cubes
of a set in a single run: it reads `/input/<id>/cube.txt` (54-letter facelet
string, Kociemba order) and writes `/output/<id>/solution.txt` (moves in the
half-turn metric).

## How it works

- **Cube model derived from the net geometry.** The six face turns are
  derived from 3D rotations of the cube's facelets, not copied from any
  solver: the facelet tables, the cubie parsing, and the move tables are all
  computed from the face layout at startup and verified against the kit's
  reference model.
- **Two-phase search.** Phase 1 drives the cube into the subgroup G1
  (corners and edges oriented, E-slice edges in the E-slice) with an IDA*
  search over the (twist, flip, slice) coordinates, guided by BFS pruning
  tables — including the combined (flip, slice) and (twist, slice) tables,
  which give the exact distance to fix each pair at once. Phase 2 finishes
  inside G1 with the 10 moves U, U2, U', D, D2, D', R2, L2, F2, B2, guided
  by the combined (corner-perm, slice-perm) and (edge-perm, slice-perm)
  pruning tables. Phase-1 endpoints are tried at increasing depth; for each
  endpoint phase 2 runs by iterative deepening from its lower bound, so the
  first solution per endpoint is its shortest.
- **Deterministic.** Every budget is a node count (10,000,000 nodes per
  cube) — the program never reads the wall clock, so two runs on the same
  set write byte-identical outputs.

## Practice-set results (kit's published set, scored with the kit's scorer)

| instance | par | solution | points |
|----------|-----|----------|--------|
| i001 | 16 | 21 | 664.4 |
| i002 | 14 | 20 | 592.0 |
| i003 | 15 | 20 | 650.0 |
| i004 | 14 | 21 | 555.6 |
| i005 | 16 | 19 | 767.3 |
| i006 | 14 | 20 | 592.0 |
| i007 | 16 | 21 | 664.4 |
| i008 | 15 | 18 | 755.6 |
| i009 | 15 | 20 | 650.0 |
| i010 | 15 | 21 | 608.2 |

**Score 649,939** (house baseline two-phase 1.0.0 scores 585,405 on the
same set). Whole-set wall time ≈ 13 s locally, inside a third of the 60 s
budget. Two executions reproduce byte for byte. On three freshly drawn
sets the solver scored 676,559 / 701,552 / 706,984 against the baseline's
587,430 / 561,341 / 616,014 — beating it on every set.

## Run it locally

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Limits

The two-phase decomposition caps how short the solutions can get on the
hard cubes: solutions average ~20 moves while the cubes' optimal solutions
are ~15–17 (scramble length 16–18, par 14–16). A near-optimal solver
(pattern-database IDA*) would score higher, but building adequate pattern
databases at runtime in JS inside the 60 s budget was judged too costly
for this build; the two-phase solver is the safe, verified floor.
