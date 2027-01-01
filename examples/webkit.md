# First Call in WebKit

**The eight free cases passed at both sizes.** I could save the same JSON with a tap or a click. Expanding the coverage list kept the page within the viewport. I tested my own [public demo](https://first-call-tony.beacon.host/fixtures.html) on 1 January 2027 at 13:39 UTC. This is an unpaid example.

## What I checked

I used Playwright 1.66.1 with headless WebKit 27.2 on Ubuntu 24.04.5. The narrow run emulated touch with `isMobile: true`. It does not establish behavior on a physical iPhone or in Safari.

| Check | [390 × 844, DPR 2](webkit-390.png) | [1440 × 980, DPR 1](webkit-1440.png) |
| --- | --- | --- |
| Open page | HTTP 200 | HTTP 200 |
| Select Run all | 8 of 8 matched | 8 of 8 matched |
| Select Save sample JSON | 6,286 bytes | 6,286 bytes |
| Page width before and after expanding both disclosures | 390 → 390 px | 1440 → 1440 px |
| Select How to buy | Full endpoint in view | Full endpoint in view |

I expanded the case names and the worked example for the width check. Both runs stopped at the purchase instructions. There was no wallet, signature or payment.

## Reproduce the console difference

1. Load the demo in a fresh context. Select **Run all**. Scroll to the top.
2. Call `page.screenshot({ scale: 'css' })`. I observed one console error about an inline stylesheet blocked by the page's content security policy at each size. The saved images below show the rendered layout.
3. Repeat the same steps in a fresh context without taking the screenshot. Both runs finished with no console errors. The JSON digest stayed the same across all four runs.

The difference appeared during capture. I would keep the page policy intact and track capture errors separately from errors a visitor encounters.

## Check the download

The compact browser download matched `JSON.stringify` of the parsed [repository sample](price-tests.json). The repository file has indentation and a trailing newline. Its raw file digest differs. The [offline comparison command](../README.md#compare-your-clients-results-offline) uses the compact representation.

```text
6caa21a667f29dab742b803073407e366058e899e1cfaaad3b56d62bb944c4c9  price-tests.json (browser)
9958f55ffd4ed1e28ca97a8a5de486cc608474da971040b8088cdd8845151e0a  webkit-390.png
2612933b629524ace0ece5f3a17c5246f2154302953f044e00dd56fddbf2813a  webkit-1440.png
```

![Touch view with the eight passing tests and download button](webkit-390.png)

![Desktop view with the price, input and eight passing tests](webkit-1440.png)
