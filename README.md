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
```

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
| Scryfall | `api/cards.js`, `api/autocomplete.js` | Card types, rules text, mana value, name suggestions |
| Saved decks | `public/js/saved-decks.js`, `js/deck-tools.js`, `deck-tools.css` | Saves named lists in the browser; open, rename, delete with undo |
| Deck price | `public/js/prices.js`, `api/prices.js` | Each card's cheapest playable printing from Scryfall; totals in US$, ฿ and A$ |
| Dev server | `server.js` | Runs the same `/api` routes locally |

The site's own server calls EDHREC and Scryfall, so the browser never hits their cross-site limits.

## Look

The page uses the Master Backbone website system: colour tokens at the top of `public/style.css`, Gloock / Figtree / IBM Plex Mono fonts, a dark header and hero, a facts strip, alternating bands and a sticky bar on phones. Restyle by changing the tokens only. It is light mode only.

## Commander Brackets

`public/js/brackets.js` holds the official bracket system as data: the five brackets, their expected game length, their card limits (Game Changers, extra turns, mass land denial, two-card combos) and the 53 Game Changers. The sources and the date they were last checked are at the top of the file. When Wizards updates the brackets, that file is the one to change.

- **Bracket check** shows what the chosen bracket means, and the lowest bracket each deck's cards allow. That floor can't see combos, speed or intent, so a deck can belong higher.
- **Across brackets** loads the commander's average deck in all five brackets and shows them side by side, with the biggest shifts.
- Scryfall marks Game Changers on each card. The app trusts that flag when it's there, so it stays right even before the file is updated.

## Saved decks and deck price

- **Saved decks.** Under "Your deck", give the pasted list a name and tap **Save deck**. The list of saved decks sits under the search form on the first screen and at the end of the results. **Open** brings back the commander, the bracket and the list, already compared. A deck can be renamed, and deleted with an undo. Decks are kept in that one browser on that one device (localStorage entry `cdb.decks`); clearing the browser's site data removes them. The logic is in `public/js/saved-decks.js` (tested in `test/saved-decks.test.js`).
- **Deck price.** A "Deck price" card under "Bracket check" adds up the average deck and the pasted deck, in US dollars, baht or Australian dollars. Each card is priced at its cheapest playable printing on Scryfall that day (Scryfall's `cheapest:usd` search; never a gold-bordered, Collector's Edition, oversized or digital copy), and cards with no price are named. Baht and Australian dollars are the US price at the day's rate, from the same source the card finder uses. It is a price to buy the cheapest copies, not a valuation of the printings you own. The logic is in `public/js/prices.js` and the route in `api/prices.js` (tested in `test/prices.test.js`).
- The page code for both is `public/js/deck-tools.js` with `public/deck-tools.css`. `app.js` only announces what happened on the page (`deck:average`, `deck:compared`, `deck:cross` and two "ended" events); the deck tools listen.

## Known limits

- **Roles are worked out from rules text.** Some cards will land in the wrong bucket. Tap a row to see the cards it counted, and fix the patterns in `classify.js` (`RX` and `rolesOf`). A card can count as more than one role.
- **Type counts come from the front face.** A double-faced card such as an MDFC spell/land counts as its front type.
- **EDHREC has no official public API.** The `json.edhrec.com` pages the app reads could change without notice. If that happens, `api/edhrec.js` is the only file that needs fixing. Keep the 12-hour cache so the app stays light on their servers.
- **Partner pairs:** paste the pair's EDHREC link instead of a name.

Data from EDHREC and Scryfall. Not affiliated with Wizards of the Coast.
