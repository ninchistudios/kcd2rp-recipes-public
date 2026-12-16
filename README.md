# KCD Roleplay recipe planner

A recipe browser, shopping-list and commission planner for the crafts of the
[KCD Roleplay](https://kcdroleplay.com) server (Kingdom Come: Deliverance II
multiplayer). It runs on your own computer and opens in your browser, laid
out as a single tall column for a second screen beside the game.

What it does:

- **Search and browse** every recipe on the
  [KCD Roleplay wiki](https://wiki.kcdroleplay.com/recipes/): what each piece
  needs, and every recipe that uses an item.
- **Plan:** pick pieces and quantities, and get the full tree of what to
  craft, gather and buy, after the stock you already hold.
- **Crafts:** set your craft levels, trades and professions; recipes above
  your level are marked.
- **Sourcing:** your gather rates and buy, vendor and market prices for the
  goods you use, with an import of the server's live market prices.
- **Commissions:** compare town commissions by XP or groschen, taking the
  cost and gathering time of the inputs into account. Estimates improve as
  you enter what the boards and the craft window show.
- **Gathering:** time your gathering trips to learn your own rates.
- **Quotes:** price a commission for another player, with or without their
  materials, as text to paste into an in-game letter.

> **About this project.** This is a public copy of a tool written for one
> player's own use. It was written to be efficient, not to be user friendly. It's shared as it is, tested in practice and working. Defects will be fixed, but no new
> features are planned nor will the project be actively maintained. You're welcome to fork it and change it as you
> like, under the MIT licence.

It isn't affiliated with KCD:MP, KCD:RP or Warhorse Studios. The recipes come
from the KCD Roleplay wiki, fetched on your own computer.

## Getting it running

Ready-built programs for Windows, macOS and Linux are provided for
non-developers, on the
[Releases](https://github.com/ninchistudios/kcd2rp-recipes-public/releases)
page. GitHub builds them from the source code in this repository whenever
a release is made: each release links to its build log, and lists every
download's SHA-256 checksum in `SHA256SUMS.txt`.

As a matter of good security practice, I encourage you to review the source
code before running it, with or without the help of a coding agent.
Developers can also run it directly with Go instead (see
[From the source code](#from-the-source-code)).

### Windows

1. Open the [Releases](https://github.com/ninchistudios/kcd2rp-recipes-public/releases)
   page and download the Windows zip (`...-windows-amd64.zip`).
2. Right-click the zip, choose **Extract All…**, and extract it somewhere
   that suits you, for example `Documents`. The planner keeps its data in a
   `data` folder beside the program, so don't run it from inside the zip.
3. Open the `kcd2rp-recipes` folder and double-click `kcd2rp-recipes.exe`.
   - Windows may say "Windows protected your PC", because the program isn't
     signed. Click **More info**, then **Run anyway**.
   - The first time, it fetches the recipes from the wiki, so you need to be
     online. That takes a few seconds.
4. Your browser opens at <http://127.0.0.1:8765/>. Bookmark it, or drag the
   tab to your second screen.

A black window stays open while the planner runs. **Keep it open** while you
use the planner; close it to stop the planner. Next time, double-click the
program again.

### macOS and Linux

Builds for macOS (Apple Silicon and Intel) and Linux are on the same
Releases page, but only the Windows build has been tested.

- Extract the `.tar.gz` into a folder of its own, open a terminal in the
  `kcd2rp-recipes` folder inside it and run `./kcd2rp-recipes`.
- On macOS, the first run may be blocked because the program isn't signed:
  open **System Settings > Privacy & Security** and click **Open Anyway**,
  or run `xattr -d com.apple.quarantine kcd2rp-recipes` in that folder.

### From the source code

If you have [Go](https://go.dev/dl/) 1.25 or later: clone this repository
and run `go run .` in its folder. The data folder is then `data` in the
current folder.

## First steps in the planner

1. **Crafts:** set your level in each craft you've taken, and your trades
   (woodcutter, miner and so on). These decide what the planner suggests you
   craft and what it suggests you buy.
2. **Search** for a piece, open it, and use **Add to plan**; the **Plan** tab
   shows everything it takes.
3. **On hand:** enter what you're carrying, so the plan only lists what's
   missing.
4. **Sourcing:** add the goods you use, with how you usually get them and
   your local prices. Commission rankings and quotes need these.

Hover over a chip or a figure for an explanation of where it comes from.

## Keeping the recipes up to date

The recipes are a copy of the wiki's recipe page, fetched the first time you
start the planner. When the wiki changes, fetch it again in either of these
ways:

- **Easiest:** stop the planner, delete `data\recipes.json`, and double-click
  the program. It fetches a fresh copy.
- **With a report of what changed:** open a terminal in the program's folder
  and run `.\kcd2rp-recipes.exe update` on Windows, or `./kcd2rp-recipes update`
  on macOS and Linux.
  It lists the recipes added, changed and removed since the last update.

## When the wiki and the game disagree

The wiki doesn't list everything the game has. For example, carpentry's
hand-held **Lantern** (level 2) and **Fine lantern** (level 4) are in the
game's craft window but not on the wiki.

- Use **⚑ Doesn't match the game?** on a recipe that's wrong, and say what
  the game shows. Flags
  are saved in `data\flags.json` and listed on the **Feedback** tab.
- Corrections go in `data\overrides.json`: you can change a wiki recipe,
  remove one, or add one the wiki lacks. The format is described in
  [AGENTS.md](AGENTS.md#correcting-the-wiki). A coding agent can write them
  for you from your flags or a screenshot of the craft window.
- Corrections are applied each time the page loads, so a browser refresh
  shows them. Corrected recipes are marked in the planner, with the wiki's
  version alongside.

## Importing market prices

The **Sourcing** tab can fill in buy, vendor and market prices from a snapshot
of the server's market, taken from the account site while you're logged in:

1. Log in at <https://account.kcdroleplay.com/#/market>.
2. Press **F12** to open the browser's developer tools and pick the
   **Network** tab, then reload the page.
3. Find the request whose response holds the market data: it's usually the
   largest one, named `me` (about 170 kB in the Size column, compressed; the
   response itself is a few MB). Click it, then **Response** or **Preview**:
   you're looking for a `realm` section with `market` and `auction` lists.
4. Right-click it, choose **Copy response**, paste it into a new text file
   and save it as `market.json`.
5. The file also holds an `account` section with your account details. Empty
   it before importing: replace everything after `"account":` up to the
   matching closing brace with `{}`. The import refuses a file whose
   `account` section isn't empty, so these details never sit in a saved
   file by mistake.
6. On the **Sourcing** tab, click **Load market snapshot…** and pick the file.

Prices are taken for the server your character is on. Only the goods you
already track are updated, unless you tick "also add goods not tracked yet".

## Where your data is kept

Your data stays on your computer, in two places:

- **In your browser:** craft levels, trades, stock, plan, prices, commission
  cards and quote settings. They belong to that browser on that computer:
  clearing the browser's site data deletes them. Use **Export** on the
  **Crafts** tab to save a backup file, and **Import** to restore it or to
  move to another browser.
- **In the `data` folder** beside the program: the recipes, your
  corrections, flags, notes, XP readings, commission boards and gathering
  trips. Copy the folder to back it up.

The planner only answers requests from your own computer, and only fetches
the wiki's recipe page. Nothing is sent anywhere else.

## Getting help from a coding agent

If something doesn't work, a coding agent (such as Claude Code) can help:
open one in the program's folder and describe the problem.
[AGENTS.md](AGENTS.md) gives it what it needs to know about the project.

## Licence

MIT: see [LICENSE](LICENSE). The bundled letter fonts are under the SIL Open
Font License, in `internal/web/static/fonts/`.
