# End-to-end tests

The real page and the real `trainer.py`, driven by Playwright in a headless Chromium. Two layouts:
`desktop` (the Mac/Windows app) and `phone` (the Android layout).

```
cd e2e
npm install                      # once
npx playwright install chromium  # once
npm test                         # all tests (about 20 s)
npx playwright test --ui         # watch them run
npm run report                   # the last run's report, with traces of failures
```

- `serve.py` builds both pages into `.out/`, copies `fixture/userdata` (real `mr_smokee` games, some reviewed) to a temp folder,
  and starts `trainer.py` on port 8790 with the fake engine. A real Stockfish is never started.
- The page cannot reach the internet during tests; a page error or console error fails the test.
- Run before every release: all green, or no release.
