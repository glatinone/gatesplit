# GateSplit · 0.2.0

[Open the live demo](https://gatesplit-glatinone.pages.dev/)

![After one approved transfer, two passes belong to the buyer, one to a friend and two have been used.](docs/demo.png)

A group-admission prototype for five fictional passes. Can a previously correct answer become unsafe to use after a friend receives one pass? All names, passes and venue rules are fictional.

## Run locally in 60 seconds

From this directory run `python3 serve.py` (Windows: `py -3 serve.py`). Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/), not a file URL or a different hostname. The desk binds to loopback 8080 and the fictional venue to 8081. Both ports must be free. Stop with Ctrl+C. Python standard library only. No model, account, key or payment is needed for this walkthrough. Do not enter credentials into the optional chat.

1. Admit 2 people. Pin this count: revision 1, three left with buyer.
2. Preview handoff, ask What gets shared?, then Cancel. Counts are unchanged, history has advanced.
3. Preview handoff, Approve 1 pass and Check the balance. The pinned copy is outdated. At revision 5 the buyer holds two, the friend one, and two people are inside.
4. Expand Which lane should my friend use? Reading venue rules is optional. Grant this separate local read to see East gate. No permission means no venue lookup.
5. Admit the friend and Try repeat scan. Expect “No unused friend pass.” Two remain with the buyer and three are inside. Reset this demo.

The page keeps one tab's ledger in memory. No QR camera, authenticated user, account transfer, check-in server, payment, email, persistence or shared-device concurrency is implemented. Revisions are not cryptographic proofs.

## Reproduce checks

Tested with Python 3.12.16 and Node 24.24.0. Pins: .python-version and .nvmrc. No npm installation is required.

```sh
node --test test.mjs tests/read.test.mjs
node tools/opening/build_network.mjs dist/gatesplit.hocon --manifest dist/agent-manifest.json --check
node tools/pinned/scripts/build_network.mjs dist/gatesplit.hocon --manifest dist/agent-manifest.json --check
```

The missing CRUSE block warning is intentional: no generated widgets. To regenerate artifacts on an editable copy, run the pinned command without --check, then repeat both checks. Each builder uses this repo’s bundled runtime parser; the older builder does not recreate a full historical runtime.

Stop the manual server before either optional browser check. Use an environment with Playwright 1.62.0 and Chromium (here Chrome for Testing 159.0.8154.59). In a new environment install the pinned Python package via `python3 -m pip install -r requirements-browser.txt`, then `python3 -m playwright install chromium`, or set CHROME_BIN to an already installed Chromium executable. Installation may require network access. The tests themselves are local. Run on a copy if preserving original screenshots and logs.

```sh
python3 tests/browser.py
python3 tests/engine_check.py
```

The first script exercises desktop, touch emulation and an unavailable venue. The second executes Cognizant's Engine in Chromium with a scripted chat function. It requests two local agents and a registered read across the desk and venue cases. It simulates an exact-origin grant in the test, checks the initial denial and cycle/limit handling, and blocks nonlocal requests. It uses a shorter transfer sequence with no cancelled preview, so its revision is 3, not 5.

## Integration boundaries

- dist/ledger.mjs is authoritative. dist/site-actions.js registers only read_counts. dist/reads.mjs validates the graph and uses the reference ActionRegistry. Page questions select routes deterministically. They are not model responses.
- The desk panel fetches two public JSON documents after a user click and matches lane metadata locally. The separate Engine test loads three peer documents, including links.json. It is not the on-page experience. The production desk requests the two JSON files from the separate venue.gatesplit-glatinone.pages.dev origin. Locally it uses port 8081. The venue panel is available on these two configured desks.
- The optional reference chat can use an external provider if someone explicitly configures one. Provider billing and data handling may then apply. Only UI mounting was tested. The manifest/router and model identifiers are configuration, not proof of successful inference.
- Cloudflare Pages serves dist/ on the production branch and peer/ on the venue branch. The Python server is for local development.

## License

GateSplit application code is MIT licensed. The bundled runtime, builders and their dependencies retain the notices identified below.

## Third-party components

[Reference runtime and later checker](https://github.com/cognizant-ai-labs/agentic-web/tree/845c2806f84c86d7d653c50ed577fda670ce138f/skills/agentify-website) and [earlier checker](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/skills/agentify-website/scripts/build_network.mjs) are from Cognizant AI Lab. Keep dist/LICENSE-upstream.txt, dist/runtime/LICENSE.txt, tools/LICENSE, embedded notices and upstream attributions. Application code and venue scenarios are separate from vendored code. No endorsement or official certification. See [challenge rules](https://cognizant-agenticweb.devpost.com/rules) and [MVP profile](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/docs/worldwide_agentic_web_mvp_spec.md).
