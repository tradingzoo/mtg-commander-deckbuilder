# Commander Deckbuilder

Type a commander and see what EDHREC's average deck runs: lands (basic and non-basic), creatures, instants, sorceries, artifacts, enchantments, planeswalkers, plus ramp, card draw, removal, board wipes, counterspells, tutors and the mana curve. Paste your own list to see the difference row by row.

It works on your phone as an installable web app (PWA).

## Run it on your computer (VS Code)

You need Node.js 18 or newer. There's nothing to install from npm.

```
npm run dev      # live data   → http://localhost:3000
npm run mock     # built-in test data, no internet needed
npm test         # card roles, bracket signals, decklist parsing, API routes
npm run test:layout  # layout bot: phones 320-412 px, tablet, landscape (needs Playwright)
npm run test:pages   # plain visit to every page at 375/975/1366 px; each must open and fit the screen (needs Playwright)
npm run walk -- <url> <outDir>  # page walk at 375/975/1366 px: pictures and a log to read (needs Playwright)
```

## Automatic checks

Every pull request, and every change to `main`, runs three things on GitHub by itself (`.github/workflows/checks.yml`): `npm test`, the layout bot, and a plain visit to every page in `public/` at 375, 975 and 1366 px (`test/pages.cjs`), so a new page is never passed unseen and no page may be wider than a laptop screen. On a pull request, look for the line **Tests and layout checks**. Other lines there, such as Vercel's, say nothing about the tests.

- Green: all three passed.
- Red: something failed. Do not merge until you have read why. The run's Summary page says in plain words what failed, and whether it was the change or the check's own setup. If it was the setup, run the check again ("Re-run jobs"). If it stops the same way twice, the check needs fixing and the change is still unchecked.
- No such line: the pull request has not been checked. That happens when it was opened before the check existed and nothing has been pushed to it since, or when it clashes with `main`. The next push to it starts the check.

The run keeps the layout pictures and logs for 14 days. A red check is a warning. GitHub refuses the merge only while a merge rule on `main` requires this check (Settings, then Branches or Rules).

The layout bot checks the sizes listed at the top of `test/layout.js` (when this was written: phones, an 800 px tablet and a phone on its side). Wider screens are looked at by the walk below.

`npm run walk` (`test/walk.cjs`) is the longer look the weekly overseer check uses. It opens the deckbuilder, the card finder and the game tracker at 375, 975 and 1366 px, uses each the way a person would, takes pictures, and ends its log with a SUMMARY of anything worth a second look: a flow that ends in an error message or a wrong number, parts spilling off the side, cut-off text, small tap areas, script errors, failed requests. Given an earlier run, it lists what is new since then. It does not pass or fail; someone reads it. Point it at the live site (the default) or at `npm run dev`, never at `npm run mock`. Give each walk a folder of its own.

## Put it online (free)

1. Push this folder to a new GitHub repo.
2. On vercel.com, click **Add New → Project**, pick the repo and click **Deploy**. Leave the settings as they are: `vercel.json` already points to `public/`.
3. On your phone, open the Vercel URL. On iPhone, tap **Share → Add to Home Screen**; on Android, tap **⋮ → Install app**.

## Game tracker (`/tracker.html`)

A separate installable app for playing Commander: life totals and commander damage per opponent's commander (partners count separately), undo, a game clock, and a game log with win rates per player and per commander. It has its own icon and manifest (`tracker.webmanifest`), works offline and keeps the screen on where the phone allows it. Games are saved on the phone (localStorage); **Back up games** in the log saves them to a file. Logic is in `public/js/tracker-core.js` (tested in `test/tracker.test.js`), the page in `public/js/tracker.js` and `public/tracker.css`.

## How it works

| Part | File | Job |
|---|---|---|
| Page | `public/index.html`, `style.css`, `js/app.js` | Search, table, curve, compare |
| Card logic | `public/js/classify.js` | Parses decklists, decides each card's type and roles |
| Brackets | `public/js/brackets.js` | The official bracket rules, the Game Changers list, and each deck's bracket floor |
| EDHREC | `api/edhrec.js` | Gets the average deck and EDHREC's type counts (cached 12h) |
| Card copy | `data/cards.json.gz`, `api/_carddb.js` | Every card (35,000+): text, cost, type, colours, Commander legality, Game Changer flag, picture links, two-card combo partners. `/api/cards` answers from it |
| Scryfall | `api/cards.js`, `api/autocomplete.js` | Only cards newer than the card copy, and name suggestions |
| Saved decks | `public/js/saved-decks.js`, `js/deck-tools.js`, `deck-tools.css` | Saves named lists in the browser; open, rename, delete with undo |
| Deck price | `public/js/prices.js`, `api/prices.js` | Each card's cheapest playable printing from Scryfall; totals in US$, ฿ and A$ |
| Dev server | `server.js` | Runs the same `/api` routes locally |

The site's own server calls EDHREC and Scryfall, so the browser never hits their cross-site limits.

## Look

The page uses the Master Backbone website system: colour tokens at the top of `public/style.css`, Gloock / Figtree / IBM Plex Mono fonts, a dark header and hero, a facts strip, alternating bands and a sticky bar on phones. Restyle by changing the tokens only. It is light mode only.

## Commander Brackets

`public/js/brackets.js` holds the official bracket system as data, as of Wizards' 14 Dec 2026 update: the five brackets (1 Exhibition, 2 Battlecruiser, 3 Clash, 4 High-Power, 5 Unlimited), their expected game length, their card limits (Game Changers and how many may be Permanent Fast Mana, extra turns, mass land denial, two-card combos) and the 59 Game Changers in Wizards' five categories. The source and the date it was last checked are at the top of the file. When Wizards updates the brackets, that file is the one to change. The bracket ids stay EDHREC's page names (`exhibition`, `core`, `upgraded`, `optimized`, `cedh`), because EDHREC still files its average decks under them.

- **Bracket check** shows what the chosen bracket means, and the lowest bracket each deck's cards allow: Game Changers, fast-mana Game Changers, two-card combos (from Commander Spellbook, through the card copy), more than one extra-turn card, mass land denial. That floor can't see speed or intent, so a deck can belong higher.
- **Across brackets** loads the commander's average deck in all five brackets and shows them side by side, with the biggest shifts.
- Scryfall marks Game Changers on each card. The app trusts that flag when it's there, so it stays right even before the file is updated.

## The card copy (`data/cards.json.gz`)

`/api/cards` looks every card up in the app's own copy of Scryfall's card list first, so a 100-card deck needs no Scryfall calls and still works when Scryfall is slow or down. Only names the copy doesn't have (a card newer than it, a misspelling) go to Scryfall, as before. The copy is 4 MB, read once per server start (about 0.3 s), and never sent to the browser.

Each card also carries `combo2`: the cards it makes a two-card combo with (Commander Spellbook: combos of exactly two cards that need nothing else, are legal in Commander, and that Spellbook rates Powerful, Spicy or Ruthless; its Exhibition, Core and Oddball pairs are slow, conditional or win nothing). The bracket check and Cut/add use it, and the bracket check names the cards behind each reason. Jumpstart theme cards (layout `front_card`) are left out.

**Refresh it** after a new set, a ban, or a Game Changers change (about a minute):

1. Download Scryfall's bulk "Oracle Cards" file: the `jsonl_download_uri` at https://api.scryfall.com/bulk-data/oracle-cards (keep its file name; the date in it becomes the copy's date).
2. Unpack the project's card database (`mtg-data/mtg.sqlite.gz`; refresh it first with `python3 -I refresh.py` for new combos).
3. `node tools/build-card-data.mjs oracle-cards-YYYYMMDDhhmmss.jsonl.gz mtg.sqlite`, then commit `data/cards.json.gz`.

The script warns when Scryfall's Game Changer flags no longer match `GAME_CHANGERS` in `brackets.js`. Tests and `npm run mock` leave the copy out (`CARD_DB=off`) so they keep using the test cards.

## Saved decks and deck price

- **Saved decks.** Under "Your deck", give the pasted list a name and tap **Save deck**. The list of saved decks sits under the search form on the first screen and at the end of the results. **Open** brings back the commander, the bracket and the list, already compared. A deck can be renamed, and deleted with an undo. Decks are kept in that one browser on that one device (localStorage entry `cdb.decks`); clearing the browser's site data removes them. The logic is in `public/js/saved-decks.js` (tested in `test/saved-decks.test.js`).
- **Deck price.** A "Deck price" card under "Bracket check" adds up the average deck and the pasted deck, in US dollars, baht or Australian dollars. Each card is priced at its cheapest playable printing on Scryfall that day (Scryfall's `cheapest:usd` search; never a gold-bordered, Collector's Edition, oversized or digital copy), and cards with no price are named. Baht and Australian dollars are the US price at the day's rate, from the same source the card finder uses. It is a price to buy the cheapest copies, not a valuation of the printings you own. The logic is in `public/js/prices.js` and the route in `api/prices.js` (tested in `test/prices.test.js`).
- The page code for both is `public/js/deck-tools.js` with `public/deck-tools.css`. `app.js` only announces what happened on the page (`deck:average`, `deck:compared`, `deck:cross` and two "ended" events); the deck tools listen.

## Known limits

- **Roles are worked out from rules text.** Some cards will land in the wrong bucket. Tap a row to see the cards it counted, and fix the patterns in `classify.js` (`RX` and `rolesOf`). A card can count as more than one role.
- **Type counts come from the front face.** A double-faced card such as an MDFC spell/land counts as its front type.
- **EDHREC has no official public API.** The `json.edhrec.com` pages the app reads could change without notice. If that happens, `api/edhrec.js` is the only file that needs fixing. Keep the 12-hour cache so the app stays light on their servers.
- **Partner pairs:** paste the pair's EDHREC link instead of a name.

Data from EDHREC, Scryfall and Commander Spellbook. Not affiliated with Wizards of the Coast.
