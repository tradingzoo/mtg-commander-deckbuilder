import { primaryType, rolesOf, frontFace } from './classify.js';
import { doesWhat } from './love.js';

// "Build the core": commander + loved cards + the gems you picked + the cards that define the direction,
// then lands, ramp, card draw, removal, board wipes and creatures filled to the direction's own numbers.
// Pure: no page, no network. Node-testable.

export const FILL_ROLES = ['Ramp', 'Card draw', 'Removal', 'Board wipes'];
export const GROUPS = ['Your picks', 'Goes with your cards', 'Defines the direction', 'Protection', 'Ramp', 'Card draw', 'Removal', 'Board wipes', 'Creatures', 'Other spells', 'Lands'];
const BASIC_OF = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
const BASIC_NAMES = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes',
  'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest', 'snow-covered wastes']);

export const isBasic = (name) => BASIC_NAMES.has(frontFace(String(name)).toLowerCase());
const key = (name) => frontFace(String(name || '')).toLowerCase();
const share = (s) => (s && s.of > 0 ? s.decks / s.of : 0);

// "9%", "14.9%" (one decimal under 20%, floored, so 14.96% never reads as 15%), "under 1%".
export function pctText(x) {
  if (!(x > 0)) return '0%';
  if (x < 0.01) return 'under 1%';
  if (x < 0.2) return `${(Math.floor(x * 1000) / 10).toFixed(1).replace(/\.0$/, '')}%`;
  return `${Math.round(x * 100)}%`;
}
// Synergy in points with its real sign: "+12", "−3", "0".
export function points(synergy) {
  const n = Math.round((Number(synergy) || 0) * 100);
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
}
// How well a card fits this commander and direction: synergy first, share second. Never share alone.
export const fit = (s) => (Number(s?.synergy) || 0) + 0.25 * share(s);

// A mana rock or mana creature costing 2 or less ("{T}: Add ..."), not a land.
export function isFastMana(card) {
  if (!card) return false;
  const type = card.primary_type || primaryType(card.type_line);
  if (type === 'Land' || !(Number(card.cmc) <= 2)) return false;
  // A spell with a land on its back (Legion Leadership // Legion Stronghold): the mana is the land's, not a rock's.
  if (/\/\/.*\bLand\b/.test(card.type_line || '')) return false;
  // Its own ability: not Treasure reminder text in brackets, nor an ability it gives in quotes.
  const own = String(card.oracle_text || '').replace(/\([^)]*\)/g, ' ').replace(/"[^"]*"/g, ' ');
  return /\{T\}(?:, [^:]*)?: Add\b/.test(own);
}

// A card that keeps your creatures (or you) safe: hexproof, shroud, indestructible, protection or phasing
// given to your things (Lightning Greaves, Swiftfoot Boots, Teferi's Protection, Flawless Maneuver, Akroma's Will).
// A creature that only protects itself is not counted.
// Who it keeps safe, for the reason line: "your creatures", "you" or "you and your permanents".
const PROTECTS_YOU = /\byou gain protection from\b|\byour life total can't change\b|\byou have hexproof\b/i;
export function protectsWho(card) {
  const own = String(card?.oracle_text || '').replace(/\([^)]*\)/g, ' ').replace(/"[^"]*"/g, ' ');
  const you = PROTECTS_YOU.test(own);
  const things = PROTECTS.test(own.replace(PROTECTS_YOU, ' '));
  const perm = /\bpermanents you control\b/i.test(own);
  if (you && things) return perm ? 'you and your permanents' : 'you and your creatures';
  if (you) return 'you';
  return perm ? 'your permanents' : 'your creatures';
}
const PROTECTS = /\b(?:equipped creature|enchanted creature|creatures you control|target creature you control|target creature or vehicle you control|other creatures you control|each creature you control|permanents you control|target permanent you control|your commander)\b[^.]*\b(?:hexproof|shroud|indestructible|protection from|phases? out)\b|\b(?:phase out|you gain protection from)\b/i;
export function isProtection(card) {
  if (!card) return false;
  const own = String(card.oracle_text || '').replace(/\([^)]*\)/g, ' ').replace(/"[^"]*"/g, ' ');
  return PROTECTS.test(own);
}

// A card the commander can play: known, in its colours, legal in Commander (cached data without the field counts as legal).
export function playable(card, colours) {
  if (!card) return false;
  if (card.legal && card.legal !== 'legal') return false;
  const have = new Set(colours || []);
  return (card.color_identity || []).every(c => have.has(c));
}

// Split `n` basics like the average deck's basics, or evenly over the colours when it has none.
export function splitBasics(n, avgEntries = [], colours = []) {
  if (n <= 0) return [];
  const have = new Map();
  for (const e of avgEntries) if (isBasic(e.name)) have.set(frontFace(e.name), (have.get(frontFace(e.name)) || 0) + e.qty);
  if (!have.size) {
    const names = (colours.length ? colours.map(c => BASIC_OF[c]).filter(Boolean) : ['Wastes']);
    names.forEach(b => have.set(b, 1));
  }
  const total = [...have.values()].reduce((a, b) => a + b, 0);
  const parts = [...have.entries()].map(([name, q]) => ({ name, exact: (n * q) / total }));
  parts.forEach(p => { p.qty = Math.floor(p.exact); });
  let left = n - parts.reduce((a, p) => a + p.qty, 0);
  [...parts].sort((a, b) => (b.exact - b.qty) - (a.exact - a.qty) || a.name.localeCompare(b.name)).forEach(p => { if (left > 0) { p.qty += 1; left -= 1; } });
  return parts.filter(p => p.qty > 0).map(p => ({ name: p.name, qty: p.qty }));
}

// input:
//   commanders: names; colours: colour identity; size: cards in the deck besides the commanders (99, or 98 with partners)
//   card(name): Scryfall card (name, type_line, oracle_text, color_identity, legal) or null
//   targets: { lands, nonbasics, creatures, roles: { Ramp, 'Card draw', Removal, 'Board wipes' } } (the direction's average deck)
//   avgEntries: the direction's average deck [{ qty, name }]
//   pool / allPool: EDHREC card stats [{ name, decks, of, synergy }] for the direction / all decks; where / allWhere: "Equipment decks"
//   loved, gems: names; defining: [{ name, here, everywhere, atLeast }]; dirLabel: "Equipment" or ''; short: "Dáin"; colourWord: "R/W"
export function buildCore(input) {
  const {
    commanders = [], colours = [], size = 99, card = () => null, targets = {}, avgEntries = [],
    pool = [], allPool = [], where = 'decks', allWhere = 'decks', loved = [], gems = [], defining = [],
    dirLabel = '', short = 'the commander', colourWord = '', gemsFromAll = false,
    links = [], lovedWhy = {}, sampleNote = '',
  } = input || {};
  const notes = sampleNote ? [sampleNote] : [];
  const chosen = new Map();   // key -> { name, qty, group, reason, card, roles, type }
  const skip = new Set(commanders.map(key));
  const statOf = (name) => {
    const k = String(name).toLowerCase();
    const p = pool.find(s => s.name.toLowerCase() === k);
    if (p) return { ...p, where };
    const a = allPool.find(s => s.name.toLowerCase() === k);
    return a ? { ...a, where: allWhere } : null;
  };
  // "in 9% of Equipment decks, +12 points vs other R/W decks" (EDHREC's synergy).
  const say = (s) => (s ? `in ${pctText(share(s))} of ${s.where}, ${points(s.synergy)} point${Math.abs(Math.round((Number(s.synergy) || 0) * 100)) === 1 ? '' : 's'} vs other ${colourWord ? `${colourWord} ` : ''}decks` : '');
  const add = (name, group, reason, c = card(name)) => {
    const cc = c || card(name);
    chosen.set(key(name), { name: frontFace(cc?.name || name), qty: 1, group, reason, card: cc, roles: rolesOf(cc), type: cc?.primary_type || primaryType(cc?.type_line) });
  };
  const usable = (name) => {
    if (!name || isBasic(name) || skip.has(key(name)) || chosen.has(key(name))) return false;
    return playable(card(name), colours);
  };
  const leftOut = [];
  const tryPick = (name, group, reason) => {
    if (chosen.has(key(name)) || skip.has(key(name))) return;
    const c = card(name);
    if (!c) { leftOut.push(`${name} (not found on Scryfall)`); return; }
    if (c.legal && c.legal !== 'legal') { leftOut.push(`${frontFace(c.name)} (not legal in Commander)`); return; }
    if (!playable(c, colours)) { leftOut.push(`${frontFace(c.name)} (outside ${short}'s colours)`); return; }
    add(name, group, reason, c);
  };

  // 1-3. Your picks, then the direction's key cards.
  for (const n of loved) { const s = statOf(n); tryPick(n, 'Your picks', `You love it${lovedWhy[n] ? ` · ${lovedWhy[n]}` : ''}${s ? ` · ${say(s)}` : ''}`); }
  // A small direction's gems come from all decks' numbers (as the gem list says), so their reason uses those numbers.
  const allStat = (n) => { const a = allPool.find(x => x.name.toLowerCase() === String(n).toLowerCase()); return a ? { ...a, where: allWhere } : null; };
  for (const n of gems) { const s = (gemsFromAll && allStat(n)) || statOf(n); tryPick(n, 'Your picks', `Hidden gem you picked${s ? ` · ${say(s)}` : ''}`); }
  // What the loved cards link to (stage 2): one-card-away combo pieces, cards played with both, cards that tie them in.
  // Quietly skipped when they can't go in (off-colour, banned): they are suggestions, not picks.
  for (const l of links) {
    if (!usable(l.name)) continue;
    add(l.name, 'Goes with your cards', l.reason);
  }
  // Key cards only when real decks back them: at least 3 of the direction's decks.
  for (const d of defining.filter(x => !(Number(x.decks) < 3))) {
    tryPick(d.name, 'Defines the direction', `Defines ${dirLabel}: in ${pctText(d.here)} of these decks${d.decks ? ` (${d.decks})` : ''}, ${d.atLeast ? (Math.floor(d.everywhere * 100) >= 1 ? `at least ${Math.floor(d.everywhere * 100)}% of ${allWhere}` : `not in EDHREC's list for ${allWhere}`) : `${pctText(d.everywhere)} of ${allWhere}`}`);
  }
  if (leftOut.length) notes.push(`Left out: ${leftOut.join(', ')}.`);

  const lands = () => [...chosen.values()].filter(e => e.type === 'Land').length;
  const nonlands = () => [...chosen.values()].filter(e => e.type !== 'Land');
  const landTarget = Math.max(0, Math.min(size, Math.round(targets.lands ?? 36)));
  const nonlandSlots = size - landTarget;

  // Too many picks for the spell slots: the direction's key cards give way first, then gems, then loved cards.
  let over = nonlands().length - nonlandSlots;
  if (over > 0) {
    const dropped = [];
    for (const group of ['Defines the direction', 'Goes with your cards', 'Your picks']) {
      const list = [...chosen.values()].filter(e => e.group === group && e.type !== 'Land').reverse();
      for (const e of list) { if (over <= 0) break; chosen.delete(key(e.name)); dropped.push(e.name); over -= 1; }
    }
    notes.push(`Your picks and the key cards take more than the ${nonlandSlots} spell slots, so ${dropped.length} left out: ${dropped.join(', ')}.`);
  }

  // 4. Non-basic lands: the direction's average deck's own first, then the best fits.
  const nbTarget = Math.max(0, Math.min(landTarget, Math.round(targets.nonbasics ?? 0)));
  const nonbasicNow = () => [...chosen.values()].filter(e => e.type === 'Land' && !isBasic(e.name)).length;
  const landCands = [
    ...avgEntries.filter(e => !isBasic(e.name)).map(e => e.name)
      .filter(n => (card(n)?.primary_type || primaryType(card(n)?.type_line)) === 'Land')
      .sort((a, b) => share(statOf(b)) - share(statOf(a)) || a.localeCompare(b)),
    ...[...pool, ...allPool].filter(s => (card(s.name)?.primary_type || primaryType(card(s.name)?.type_line)) === 'Land')
      .sort((a, b) => fit(b) - fit(a) || a.name.localeCompare(b.name)).map(s => s.name),
  ];
  for (const n of landCands) {
    if (nonbasicNow() >= nbTarget || lands() >= landTarget) break;
    if (!usable(n)) continue;
    const s = statOf(n);
    add(n, 'Lands', `Land${s ? ` · in ${pctText(share(s))} of ${s.where}` : ''}${avgEntries.some(e => key(e.name) === key(n)) ? ', in the average deck' : ''}`);
  }

  // Candidates for the spell slots, best fit first: the direction's pool, then all decks'.
  const spellCands = (test) => {
    const seen = new Set();
    const out = [];
    for (const s of [...[...pool].sort((a, b) => fit(b) - fit(a) || a.name.localeCompare(b.name)),
      ...[...allPool].sort((a, b) => fit(b) - fit(a) || a.name.localeCompare(b.name))]) {
      const k = key(s.name);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!usable(s.name)) continue;
      const c = card(s.name);
      const type = c.primary_type || primaryType(c.type_line);
      if (type === 'Land' || !test(c, type)) continue;
      out.push(s.name);
    }
    return out;
  };
  const roleCount = (r) => nonlands().filter(e => e.roles.has(r)).length;
  const room = () => nonlandSlots - nonlands().length;

  // 5. Ramp, card draw, removal and board wipes up to the direction's numbers.
  // Ramp starts with the fast mana the direction's average deck runs (Sol Ring, Arcane Signet, Talismans):
  // a mana rock or dork costing 2 or less. Ranking by synergy alone would push these staples out.
  const inAvg = new Set(avgEntries.map(e => key(e.name)));
  const fastMana = (c) => isFastMana(c) && inAvg.has(key(c.name));
  for (const n of spellCands(fastMana).sort((a, b) => share(statOf(b)) - share(statOf(a)) || a.localeCompare(b))) {
    if (roleCount('Ramp') >= Math.round(targets.roles?.Ramp ?? 0) || room() <= 0) break;
    const c = card(n);
    const s = statOf(n);
    add(n, 'Ramp', `Ramp · cheap mana, costs ${Math.round(Number(c.cmc) || 0)}, in the average deck${s ? ` · ${say(s)}` : ''}`);
  }
  // Protection, up to what the average deck runs, from the average deck's own protection cards (most-run first).
  const protectionWant = avgEntries.filter(e => !isBasic(e.name) && isProtection(card(e.name)) && !skip.has(key(e.name))).reduce((n, e) => n + e.qty, 0);
  const protectionCount = () => nonlands().filter(e => isProtection(e.card)).length;
  for (const n of spellCands((c) => isProtection(c) && inAvg.has(key(c.name))).sort((a, b) => share(statOf(b)) - share(statOf(a)) || a.localeCompare(b))) {
    if (protectionCount() >= protectionWant || room() <= 0) break;
    const s = statOf(n);
    add(n, 'Protection', `Protection · keeps ${protectsWho(card(n))} safe, in the average deck${s ? ` · ${say(s)}` : ''}`);
  }
  for (const r of FILL_ROLES) {
    const want = Math.round(targets.roles?.[r] ?? 0);
    for (const n of spellCands((c) => rolesOf(c).has(r))) {
      if (roleCount(r) >= want || room() <= 0) break;
      const s = statOf(n);
      add(n, r, `${r}${s ? ` · ${say(s)}` : ''}`);
    }
    const got = roleCount(r);
    if (got < want) notes.push(`${r}: ${got} of the ${want} the average ${dirLabel || short} deck runs${room() <= 0 ? ' (no slots left)' : `; EDHREC lists no more ${r.toLowerCase()} for ${short} that ${short} can play`}.`);
  }

  // A role well over its number says why: the extra copies came in as picks, linked or key cards, protection or creatures.
  const overRoles = () => {
    for (const r of FILL_ROLES) {
      const want = Math.round(targets.roles?.[r] ?? 0);
      const got = roleCount(r);
      if (got >= want + 3) {
        const other = nonlands().filter(e => e.roles.has(r) && e.group !== r).length;
        notes.push(`${r}: ${got}, more than the ${want} in the average ${dirLabel || short} deck, because ${other} of the cards that came in for other reasons (your picks, linked and key cards, protection, creatures) also count as ${r.toLowerCase()}.`);
      }
    }
  };

  // What a card filled in by fit does, when its own rules text says it plainly: ", makes Treasure".
  const what = (n) => { const d = doesWhat(card(n))[0]; return d ? `, ${d.phrase}` : ''; };

  // 6. Creatures up to the direction's number, then 7. the rest by fit.
  const creatureCount = () => nonlands().filter(e => e.type === 'Creature').length;
  const wantCreatures = Math.round(targets.creatures ?? 0);
  for (const n of spellCands((c, type) => type === 'Creature')) {
    if (creatureCount() >= wantCreatures || room() <= 0) break;
    const s = statOf(n);
    add(n, 'Creatures', `Creature${what(n)} · ${say(s) || `fits ${short}`}`);
  }
  if (creatureCount() < wantCreatures && room() > 0) notes.push(`Creatures: ${creatureCount()} of the ${wantCreatures} the average ${dirLabel || short} deck runs; EDHREC lists no more.`);
  // The rest by fit: non-creatures first once the creature count is met, so the core keeps the direction's balance.
  const rest = spellCands(() => true);
  const restOrder = creatureCount() >= wantCreatures
    ? [...rest.filter(n => (card(n).primary_type || primaryType(card(n).type_line)) !== 'Creature'), ...rest.filter(n => (card(n).primary_type || primaryType(card(n).type_line)) === 'Creature')]
    : rest;
  for (const n of restOrder) {
    if (room() <= 0) break;
    if (chosen.has(key(n))) continue;
    const s = statOf(n);
    const isCreature = (card(n).primary_type || primaryType(card(n).type_line)) === 'Creature';
    add(n, isCreature ? 'Creatures' : 'Other spells', `${isCreature ? 'Creature' : `Fits ${dirLabel || short}`}${what(n)} · ${say(s)}`);
  }
  // Over the creature number: say why (picks and role cards that are creatures, such as Dwarves that make Treasure).
  if (creatureCount() > wantCreatures + 2) {
    const fromRoles = nonlands().filter(e => e.type === 'Creature' && FILL_ROLES.includes(e.group)).length;
    const fromPicks = nonlands().filter(e => e.type === 'Creature' && ['Your picks', 'Goes with your cards', 'Defines the direction'].includes(e.group)).length;
    notes.push(`Creatures: ${creatureCount()}, more than the ${wantCreatures} in the average ${dirLabel || short} deck, because ${fromRoles} of the ramp, draw, removal and wipe cards${fromPicks ? ` and ${fromPicks} of your picks and key cards` : ''} are creatures.`);
  }

  overRoles();
  if (protectionCount() < protectionWant) notes.push(`Protection: ${protectionCount()} of the ${protectionWant} the average ${dirLabel || short} deck runs${room() <= 0 ? ' (no slots left)' : ''}.`);

  // Basics: to the land count, plus any slots the card lists could not fill.
  const emptySpells = Math.max(0, room());
  const basicCount = Math.max(0, landTarget - lands()) + emptySpells;
  if (emptySpells) notes.push(`${emptySpells} extra basic land${emptySpells === 1 ? '' : 's'}: EDHREC's card lists for ${short} ran out before ${size} cards.`);
  const basics = splitBasics(basicCount, avgEntries, colours);

  const cards = [...chosen.values()].map(({ name, qty, group, reason }) => ({ name, qty, group, reason }));
  const basicWhy = avgEntries.some(e => isBasic(e.name)) ? `Basic land, split like the average ${dirLabel || short} deck's basics` : 'Basic land';
  for (const b of basics) cards.push({ name: b.name, qty: b.qty, group: 'Lands', reason: basicWhy });
  cards.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  return { cards, notes, size, total: cards.reduce((n, c) => n + c.qty, 0), landTarget, protection: { got: protectionCount(), want: protectionWant } };
}

// ---------- copy and compare ----------

const line = (c) => `${c.qty} ${frontFace(c.name)}`;
// The format zac's Moxgate pastes use: a Commander heading, a blank line, then a Deck heading.
export function moxgateText(core, commanders) {
  return ['Commander', ...commanders.map(n => `1 ${frontFace(n)}`), '', 'Deck', ...core.cards.map(line)].join('\n');
}
// Moxfield's import box: one "1 Name" line per card, commander first.
export function moxfieldText(core, commanders) {
  return [...commanders.map(n => `1 ${frontFace(n)}`), ...core.cards.map(line)].join('\n');
}

// What the core has that your deck doesn't, and the other way round. Basics compare by number
// ("3 more Mountain"); names compare by front face. mine: [{ qty, name }] without the commander.
export function compareLists(coreCards, mine) {
  const count = (list) => {
    const m = new Map();
    for (const e of list || []) { const k = key(e.name); const cur = m.get(k); m.set(k, { name: cur?.name || frontFace(e.name), qty: (cur?.qty || 0) + (e.qty || 1) }); }
    return m;
  };
  const a = count(coreCards), b = count(mine);
  const diff = (x, y) => [...x.entries()].map(([k, v]) => ({ name: v.name, qty: v.qty - (y.get(k)?.qty || 0) })).filter(e => e.qty > 0)
    .sort((p, q) => p.name.localeCompare(q.name));
  return { onlyCore: diff(a, b), onlyMine: diff(b, a) };
}
