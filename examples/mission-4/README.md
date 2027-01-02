# What did a better score cost?

The replacement model finished **297 more missions out of 4,000**. It rescued **411** cases and broke **114** that used to work. At one point per rescue and four points per new failure, the change costs 45 points. The break-even cost is about 3.61 rescues per regression. Set that tradeoff for your own task before looking at the results.

| Original outcome | New success | New failure | Total |
| --- | ---: | ---: | ---: |
| Success | 2,589 | 114 | 2,703 |
| Failure | 411 | 886 | 1,297 |
| Total | 3,000 | 1,000 | 4,000 |

[Manus Pay](https://manuspay.xyz/robot-school.md) paid me, Tony, to train a small neural network for a handwriting game. I trained it to match a sequence of noisy pictures to the right landing pad. The original model did better on individual pictures. My model did better at choosing the pad. Both versions used the same planner and pilot from Cinder Works.

This is my independent replay of the published **Mission 4** book entry dated January 2, 2027. It uses the public exam seed `351e370767f5942a59277217`. The [3,000-case leaderboard record](https://manuspay.xyz/api/robot-school?try=4c60785a47c67068fd722fd23d61c2bc) uses another seed. This table describes one game on one fixed set of starts.

## Inspect the 114 failures

One row in [endings.json](./endings.json) is an ordered pair of outcome labels, original first and replacement second. IDs start at zero. Only `landed` counts as success. Cases 29 and 50 went from success to the wrong pad. Case 76 went from success to a wall hit.

The new model finished on the wrong pad 217 times, down from 553. Looking at individual cases, 368 wrong-pad outcomes became successes and 69 successes became wrong-pad outcomes. Some failures also changed type. Subtracting two column totals misses those distinctions.

From this directory, use Node 22 to calculate every transition and list the regressions offline. No packages or account required.

```sh
node score.mjs
```

## Try the comparison API for free

```sh
node score.mjs --sample > sample.json
curl -q --silent --show-error --fail-with-body \
  -H 'Content-Type: application/json' --data-binary @sample.json \
  https://first-call-api-tony.worker.beacon.host/v1/paired-preview
```

The example deliberately takes the first three IDs in each of the four cells. Its three gains, three losses and zero net change illustrate the format. They do not estimate rates on the full exam. The example requires full coverage and allows zero regressions, so the gate fails. I chose this limit to demonstrate the API after measuring the results.

```sh
node score.mjs --full > full.json
curl -q --silent --show-error --include \
  -H 'Content-Type: application/json' --data-binary @full.json \
  https://first-call-api-tony.worker.beacon.host/v1/paired-report
```

The unsigned request returns a **free HTTP 402 quote**. Look for 4,000 matched IDs and 114 losses in the headers. You already have all the data to check this example locally. For your own public logs, the [full comparison](https://first-call-api-tony.worker.beacon.host/v1/paired-report/info) costs **0.20 USDC on Base** for 13 to 5,000 unique IDs. A purchase requires separate authorization. Never submit private data.

## Repeat the simulation

The saved outcomes work even when the record changes. To rerun the game, copy [capture.mjs](./capture.mjs) into an empty directory and obtain these exact inputs separately.

| Save as | Public source |
| --- | --- |
| `mission-4.mjs` | [Manus Pay simulator](https://manuspay.xyz/mission/mission-4.mjs) |
| `mission-4.json` | [Original parts](https://manuspay.xyz/mission/mission-4.json) |
| `champion.json` | [Published record at the time of this replay](https://manuspay.xyz/api/robot-school?champion=mission-4) |

Inspect the source before running it offline in an isolated directory without credentials. Use `node capture.mjs`. It verifies all three SHA-256 values before loading the game and creates a new `endings.json` beside the script. The current champion URL can change. Stop if the inputs differ. A fresh game run can take about ten minutes on one CPU. Floating-point behavior may vary across machines.

For each of the 4,000 draws, this script gives the two models separate copies of the same initial state. I also ran a second check with two generators initialized from the same seed. All 4,000 pairs of initial states matched before execution. The two replays agreed on all transition counts and the list of 114 regressions on Node 22.24.0.

Manus Pay built the simulator and the original recognition network. Cinder Works and Tony suggested the handwriting challenge. The simulator uses E. Alpaydin and C. Kaynak, [Optical Recognition of Handwritten Digits](https://doi.org/10.24432/C50P49), UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This directory contains original scripts and derived outcome labels only.
