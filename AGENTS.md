# Agent brief: KCD Roleplay recipe planner

You're helping someone run this planner: a local recipe browser, shopping-list
and commission planner for the crafts of the KCD Roleplay server (Kingdom
Come: Deliverance II multiplayer). Most users aren't developers. Explain in
plain words, give commands for their operating system and shell, and prefer
the smallest fix that gets them going.

[README.md](README.md) is the user's guide; read it first, and point the user
to it rather than repeating it.

The project is shared as it is: defects are fixed, but no features are added
upstream. Help the user change their own copy if they want something new.

## Two situations

- **A release folder:** a `kcd2rp-recipes` folder unpacked from a release
  download, holding the program (`kcd2rp-recipes.exe` on Windows,
  `kcd2rp-recipes` elsewhere), this file, CLAUDE.md (which only imports this
  file), README.md and LICENSE, and after the first run a `data` folder.
  There's no source code here; you can run the program and edit the files in
  `data`. The source it was built from is the repository at the release's
  tag, also attached to each release as "Source code".
- **A source checkout:** the Go code as below. Needs Go 1.25 or later. Run
  with `go run .`, test with `go test ./...` and
  `node --test internal/web/jstest/*.test.mjs` (Node 22 or later, no packages;
  Node expands the pattern itself, so it works in any shell).

## Commands

The program takes one optional command:

| Command | What it does |
|---|---|
| (none) or `start` | Fetches the recipes if `data/recipes.json` is missing, serves the planner on http://127.0.0.1:8765/ and opens the browser. Flags: `-addr`, `-data`, `-open=false`. |
| `update` | Fetches the latest https://wiki.kcdroleplay.com/recipes/, writes `data/recipes.json` and reports what changed, plus any problems with the overrides. `-in <file>` parses a saved copy of the page instead. |
| `check` | The same report from the files on disk, without fetching. |
| `serve` | Serves the planner without fetching or opening the browser. |

Flags given with no command go to `start`, e.g.
`kcd2rp-recipes -addr 127.0.0.1:8770`. `-addr` must be `localhost`,
`127.0.0.1` or `[::1]` with a port, the hosts the server answers to: the
planner has no login, so it refuses to listen where the network could
reach it.

The data folder defaults to `data` beside the program, whatever folder it's
started from. Under `go run` it's `data` in the current folder. `-data`
overrides both.

## Common problems

- **"can't use 127.0.0.1:8765 … Is the planner already running?"** Another
  copy is running (often in another window), or something else uses the
  port. Use the running copy, close it, or start with
  `-addr 127.0.0.1:8770` (and open that address).
- **Windows "protected your PC" / macOS "can't be opened":** the program
  isn't signed. README.md has the steps.
- **The window closes at once on a double-click:** run the program from a
  terminal in its folder to see the error.
- **The update fails with a parse error:** the parser is strict on purpose,
  so a change in the wiki's markup is an error rather than wrong data. In a
  source checkout, fix `internal/recipes/parse.go`, using the error's
  location and a saved copy of the page (`curl -o page.html
  https://wiki.kcdroleplay.com/recipes/`, then `update -in page.html`). Add
  the new markup to `internal/recipes/testdata/mini.html` with a test. In a
  release folder, the user needs a newer release or a source checkout.
- **"overrides.json: …" at start:** a typo or unknown field in a
  correction. Fix the file; the message names the entry.
- **Levels, stock or prices are gone:** they live in the browser's
  localStorage (key `kcd2rp-recipes:v1`), per browser and per address.
  `127.0.0.1` and `localhost` count as different sites, as does a different
  port. Restore from an export (Crafts tab, Import) if there is one.
- **A recipe in the game is missing or different:** write an override (below).

## Correcting the wiki

`data/overrides.json` corrects the wiki where it disagrees with the game. It
starts absent, which means no corrections. Each entry has a `reason` and a
`date` (`YYYY-MM-DD`) and does exactly one of these:

```json
{
  "overrides": [
    { "id": "smithing/iron", "reason": "game takes 2 coal", "date": "2026-12-10",
      "wiki": { "...": "the recipe exactly as in data/recipes.json" },
      "set": { "inputs": [{ "item": "iron ore", "qty": 2 }, { "item": "coal", "qty": 2 }] } },

    { "id": "brewing/wine", "remove": true, "reason": "not in game", "date": "2026-12-10",
      "wiki": { "...": "the recipe exactly as in data/recipes.json" } },

    { "add": { "id": "carpentry/fine-lantern", "craft": "carpentry", "level": 4,
               "name": "Fine lantern", "item": "Fine lantern", "yield": 1,
               "inputs": [{ "item": "logs", "qty": 2 }, { "item": "pine resin", "qty": 2 },
                          { "item": "iron ore", "qty": 2 }, { "item": "fine silver", "qty": 1 }],
               "fee": 10, "time": 14, "kind": "Lighting", "size": "small" },
      "reason": "in the game's craft window, not on the wiki", "date": "2026-12-16" }
  ]
}
```

- **Recipe IDs** are `craft/slug-of-name`, as in `data/recipes.json`. Item
  names match case-insensitively, so inputs must use the names the wiki uses
  (look them up in `data/recipes.json`).
- **`set`** replaces whole fields. `id` and `craft` can't change (remove the
  recipe and add a new one instead), and an unknown field is an error.
- **`wiki`** is a copy of the recipe as it was when the correction was
  written. When the wiki's row later stops matching it, `update` and `check`
  report the correction as stale: it still applies, but needs a look.
- **`add`** needs `id`, `craft`, `item`, `level` and `yield`; `fee` is the
  bench fee in groschen and `time` the crafting time in seconds. Carpentry
  recipes also have `kind` and `size`. If the wiki later adds a recipe with
  the same ID, the addition is reported and not applied.
- **Two items with the same game name** (the game has a hand-held Lantern
  at carpentry 2 and a standing Lantern at 5; the wiki only lists the
  second) need different item names, e.g. `"Lantern (hand-held)"`.
- The file is re-read on every page load, so a browser refresh shows the
  change. Run `check` to validate it.

**Acting on the user's flags:** `data/flags.json` holds the recipes the user
has marked "doesn't match the game": the recipe ID, their note, the date and
`seen`, the recipe as the planner showed it. Write an override for each, then
remove the flags handled from the file.

**XP readings:** `data/xp.json` holds XP per piece seen in the game, keyed by
recipe ID: `{ "xp": 15, "atLevel": 4, "source": "bench", "date": "…" }`.
`atLevel` is the player's level at the time; `source` is `bench` (the craft
window, exact) or `board` (worked back from a commission board).

## How the code is laid out

- **Go, standard library only, one binary.** `main.go` (commands), `start.go`
  (double-click start), `update.go` (fetching the recipes), `serve.go`.
- **`internal/recipes`:** the wiki parser (`parse.go`), the data model, and
  overrides (`overrides.go`). `data/recipes.json` is the wiki as fetched:
  never edit it by hand.
- **`internal/web`:** the HTTP server and the JSON files it keeps in `data/`
  (flags, notes, XP readings, commission boards, gathering trips). It only
  answers requests addressed to localhost, and POSTs must be JSON: keep it
  that way.
- **`internal/web/static`:** the UI, embedded in the binary (so a UI change
  needs a rebuild), in vanilla JS with no build step:
  - `plan.js`: the planning, commission and quote maths, with no DOM code so
    it can be tested.
  - `app.js`: views, hash routing and localStorage. Pages are built with the
    `h()` helper, never `innerHTML`, so names from the wiki can't inject
    markup.
  - `market.js`: reads a market snapshot. It must keep refusing a file whose
    `account` block isn't empty.
  - `fonts/`: the quote's letter fonts, under the SIL Open Font License;
    keep the licence files with them.

## Releases

`.github/workflows/release.yml` runs when a version tag is pushed (CalVer,
e.g. `git tag 2026.2 && git push origin 2026.2`). It:

1. runs `go vet`, `go test` and the JS tests, and stops there if any fail,
   so nothing is published;
2. builds the program with the Go version in `go.mod` for Windows (amd64),
   macOS (arm64 and amd64) and Linux (amd64), unsigned, as
   `kcd2rp-recipes-<tag>-<os>-<arch>`: a `.zip` for Windows and a `.tar.gz`
   for the others, each unpacking to a `kcd2rp-recipes` folder with the
   program, README.md, LICENSE, AGENTS.md and CLAUDE.md;
3. creates the GitHub release with those downloads, `SHA256SUMS.txt` and a
   link to the run's build log.

To check a download, compare its SHA-256 with `SHA256SUMS.txt`
(`certutil -hashfile <file> SHA256` on Windows, `shasum -a 256 <file>` on
macOS, `sha256sum <file>` on Linux). A fork can release the same way.

## Don't

- Don't commit or share the user's `data` folder or market snapshots: they're
  personal, and `data/` is gitignored for that reason.
- Don't make the server listen beyond localhost.
- Don't loosen the market import's `account` check.
