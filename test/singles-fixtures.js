// Singles deals fixtures (Deals page, Singles view).
// Real data saved 2026-12-08: Scryfall printings (trimmed to the fields the matcher reads) and Sabai Cards' search page
// for "Sol Ring" (11 of its 83 rows, chosen for the hard cases: rows with no Scryfall id, foils filed as "regular",
// The List reprints, a sold-out row). The Gimli printings are test data shaped like Scryfall's, priced so the mock
// stores give a few deals in both regions.

// The top Commander cards by EDHREC rank (Scryfall order=edhrec, 2026-12-08), with Gimli first so the mock stores
// (which answer for Gimli) give the first batch some copies.
export const TOP_NAMES = ["Gimli of the Glittering Caves", "Sol Ring", "Command Tower", "Arcane Signet", "Exotic Orchard", "Reliquary Tower", "Swords to Plowshares", "Swiftfoot Boots", "Lightning Greaves", "Path to Exile", "Path of Ancestry", "Counterspell", "Fellwar Stone", "Rogue's Passage", "Evolving Wilds", "Cultivate", "Thought Vessel", "Blasphemous Act", "Farseek", "Bojuka Bog", "Beast Within", "Nature's Lore", "Heroic Intervention", "Chaos Warp", "Rampant Growth", "Terramorphic Expanse", "Mind Stone", "Myriad Landscape", "An Offer You Can't Refuse", "Dark Ritual", "Birds of Paradise", "Polluted Delta", "Fabled Passage", "Flooded Strand", "Skullclamp", "Three Visits", "Misty Rainforest", "Kodama's Reach", "Bloodstained Mire", "Solemn Simulacrum", "Windswept Heath", "Rhystic Study", "Wooded Foothills", "Verdant Catacombs", "Watery Grave", "Scalding Tarn", "Marsh Flats", "Arcane Denial", "Reanimate", "Llanowar Elves", "Arid Mesa", "Negate", "Hallowed Fountain", "Commander's Sphere", "Cyclonic Rift", "Godless Shrine", "Breeding Pool", "Steam Vents", "Swan Song", "Toxic Deluge", "Blood Crypt", "Generous Gift", "Demonic Tutor", "Smothering Tithe", "Stomping Ground", "Ancient Tomb", "Overgrown Tomb", "Sacred Foundry", "Brainstorm", "Deflecting Swat", "Sulfur Falls", "Clifftop Retreat", "Urborg, Tomb of Yawgmoth", "Boseiju, Who Endures", "Esper Sentinel", "Temple Garden", "Yavimaya, Cradle of Growth", "Dragonskull Summit", "Fierce Guardianship", "Glacial Fortress", "Chromatic Lantern", "Temple of the False God", "Isolated Chapel", "Sunken Hollow", "Talisman of Dominance", "Otawara, Soaring City", "Cinder Glade", "City of Brass", "Garruk's Uprising", "Feed the Swarm", "Smoldering Marsh", "Frantic Search", "The One Ring", "Hinterland Harbor", "Drowned Catacomb", "Faithless Looting", "Prairie Stream", "Vandalblast", "Mystic Remora", "Elvish Mystic"];

export const SOLRING_PRINTS = [
 {
  "id": "fc817e07-c1f3-469f-9cf7-0945dea7400f",
  "name": "Sol Ring",
  "set": "trc",
  "set_name": "Star Trek Commander",
  "collector_number": "499",
  "lang": "en",
  "finishes": [
   "nonfoil",
   "foil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": [
   "surgefoil",
   "universesbeyond"
  ],
  "released_at": "2026-11-13",
  "prices": {
   "usd": "1.37",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F726040%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/trc/499/sol-ring?utm_source=api"
 },
 {
  "id": "b79cb394-eb91-4b3b-91d4-c6a0f723feb1",
  "name": "Sol Ring",
  "set": "c14",
  "set_name": "Commander 2014",
  "collector_number": "270",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2014-11-07",
  "prices": {
   "usd": "1.95",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F94434%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/c14/270/sol-ring?utm_source=api"
 },
 {
  "id": "4f152dd9-2b35-45b2-90fe-8c71d0634226",
  "name": "Sol Ring",
  "set": "fdc",
  "set_name": "Foundations Commander",
  "collector_number": "286",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2026-10-02",
  "prices": {
   "usd": "1.21",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F719218%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/fdc/286/sol-ring?utm_source=api"
 },
 {
  "id": "3b6a6593-b08f-4627-99a5-45d68f6e1c59",
  "name": "Sol Ring",
  "set": "plst",
  "set_name": "The List",
  "collector_number": "BLC-129",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2026-08-10",
  "prices": {
   "usd": "2.64",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F710613%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/plst/BLC-129/sol-ring?utm_source=api"
 },
 {
  "id": "d1d8d32d-ebb2-46c2-b909-b7f71d33159e",
  "name": "Sol Ring",
  "set": "mb2",
  "set_name": "Mystery Booster 2",
  "collector_number": "233",
  "lang": "en",
  "finishes": [
   "nonfoil",
   "foil"
  ],
  "frame": "future",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2024-08-02",
  "prices": {
   "usd": "2.79",
   "usd_foil": "55.97",
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F562505%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/mb2/233/sol-ring?utm_source=api"
 },
 {
  "id": "65b145dd-8529-4bff-b381-b4be53f24b54",
  "name": "Sol Ring",
  "set": "sld",
  "set_name": "Secret Lair Drop",
  "collector_number": "1604",
  "lang": "en",
  "finishes": [
   "nonfoil",
   "foil"
  ],
  "frame": "2015",
  "frame_effects": [
   "inverted"
  ],
  "border_color": "borderless",
  "full_art": false,
  "promo_types": [
   "universesbeyond"
  ],
  "released_at": "2024-06-24",
  "prices": {
   "usd": "70.03",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F555447%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/sld/1604/sol-ring?utm_source=api"
 },
 {
  "id": "6d5b06e4-bbc8-405b-bc53-1380dba3696e",
  "name": "Sol Ring",
  "set": "plst",
  "set_name": "The List",
  "collector_number": "CMD-261",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2003",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2023-05-08",
  "prices": {
   "usd": "2.01",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F496222%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/plst/CMD-261/sol-ring?utm_source=api"
 },
 {
  "id": "38d347b7-dc17-417a-ab07-29fe99b9a101",
  "name": "Sol Ring",
  "set": "plst",
  "set_name": "The List",
  "collector_number": "C21-263",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2021-11-29",
  "prices": {
   "usd": "1.98",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F275363%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/plst/C21-263/sol-ring?utm_source=api"
 },
 {
  "id": "1b3a4537-1d51-47ac-a12e-6b8d68f530e6",
  "name": "Sol Ring",
  "set": "plst",
  "set_name": "The List",
  "collector_number": "C18-222",
  "lang": "en",
  "finishes": [
   "nonfoil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2019-11-07",
  "prices": {
   "usd": "4.54",
   "usd_foil": null,
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F203071%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/plst/C18-222/sol-ring?utm_source=api"
 },
 {
  "id": "e5ba8c01-b6f5-486d-b300-cbae2c2b5edf",
  "name": "Sol Ring",
  "set": "pf19",
  "set_name": "MagicFest 2019",
  "collector_number": "7",
  "lang": "en",
  "finishes": [
   "nonfoil",
   "foil"
  ],
  "frame": "2015",
  "frame_effects": null,
  "border_color": "black",
  "full_art": false,
  "promo_types": null,
  "released_at": "2019-01-01",
  "prices": {
   "usd": "4.48",
   "usd_foil": "6.83",
   "usd_etched": null
  },
  "purchase_uris": {
   "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F194575%3Fpage%3D1"
  },
  "scryfall_uri": "https://scryfall.com/card/pf19/7/sol-ring?utm_source=api"
 }
];

export const AU_PRINTS = {
 "Swords to Plowshares": [
  {
   "id": "7d839f21-68c7-47db-8407-ff3e2c3e13b4",
   "name": "Swords to Plowshares",
   "set": "dmr",
   "set_name": "Dominaria Remastered",
   "collector_number": "31",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2023-01-13",
   "prices": {
    "usd": "1.87",
    "usd_foil": "3.29",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F449580%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/dmr/31/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "375fd2cb-443b-4be4-ad60-6d1a8e74f510",
   "name": "Swords to Plowshares",
   "set": "ice",
   "set_name": "Ice Age",
   "collector_number": "54",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "1993",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "1995-06-03",
   "prices": {
    "usd": "11.33",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F4912%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/ice/54/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "8bd501ae-5814-4336-a45b-2b88cb85d29e",
   "name": "Swords to Plowshares",
   "set": "4ed",
   "set_name": "Fourth Edition",
   "collector_number": "52",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "1993",
   "frame_effects": null,
   "border_color": "white",
   "full_art": false,
   "promo_types": null,
   "released_at": "1995-04-01",
   "prices": {
    "usd": "5.66",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F1944%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/4ed/52/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "057d2410-30d3-4b7a-9dc3-f2512c1cf31c",
   "name": "Swords to Plowshares",
   "set": "3ed",
   "set_name": "Revised Edition",
   "collector_number": "41",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "1993",
   "frame_effects": null,
   "border_color": "white",
   "full_art": false,
   "promo_types": null,
   "released_at": "1994-04-11",
   "prices": {
    "usd": "7.78",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F1584%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/3ed/41/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "80590c26-285e-4b7b-9ee5-62956dba4ad7",
   "name": "Swords to Plowshares",
   "set": "spg",
   "set_name": "Special Guests",
   "collector_number": "54",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "inverted"
   ],
   "border_color": "borderless",
   "full_art": false,
   "promo_types": [
    "boosterfun"
   ],
   "released_at": "2024-08-02",
   "prices": {
    "usd": "19.00",
    "usd_foil": "62.80",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F559739%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/spg/54/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "ea68cf78-e200-4169-89f4-cdee3aa13592",
   "name": "Swords to Plowshares",
   "set": "m3c",
   "set_name": "Modern Horizons 3 Commander",
   "collector_number": "173",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": [
    "ripplefoil"
   ],
   "released_at": "2024-06-14",
   "prices": {
    "usd": "1.90",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F552922%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/m3c/173/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "c6563536-2751-4b09-8e28-23438eb32533",
   "name": "Swords to Plowshares",
   "set": "ltc",
   "set_name": "Tales of Middle-earth Commander",
   "collector_number": "178",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": [
    "universesbeyond"
   ],
   "released_at": "2023-06-23",
   "prices": {
    "usd": "1.96",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F499538%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/ltc/178/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "5ae3067d-768b-40e7-80d6-08cc42f162b6",
   "name": "Swords to Plowshares",
   "set": "dmr",
   "set_name": "Dominaria Remastered",
   "collector_number": "275",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "1997",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": [
    "boosterfun"
   ],
   "released_at": "2023-01-13",
   "prices": {
    "usd": "1.63",
    "usd_foil": "11.19",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F449603%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/dmr/275/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "cc9ece2f-7eda-4fc5-a562-3e16e71560e9",
   "name": "Swords to Plowshares",
   "set": "sta",
   "set_name": "Strixhaven Mystical Archive",
   "collector_number": "10",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil",
    "etched"
   ],
   "frame": "2015",
   "frame_effects": [
    "showcase"
   ],
   "border_color": "borderless",
   "full_art": false,
   "promo_types": null,
   "released_at": "2021-04-23",
   "prices": {
    "usd": "6.05",
    "usd_foil": "16.35",
    "usd_etched": "13.78"
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F233369%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/sta/10/swords-to-plowshares?utm_source=api"
  },
  {
   "id": "a5d364f3-e3e7-46fb-8273-aabd56ded0c5",
   "name": "Swords to Plowshares",
   "set": "sta",
   "set_name": "Strixhaven Mystical Archive",
   "collector_number": "73",
   "lang": "ja",
   "finishes": [
    "nonfoil",
    "foil",
    "etched"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "borderless",
   "full_art": false,
   "promo_types": null,
   "released_at": "2021-04-23",
   "prices": {
    "usd": "28.48",
    "usd_foil": "39.17",
    "usd_etched": "25.42"
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F233495%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/sta/73/ja/%E5%89%A3%E3%82%92%E9%8D%AC%E3%81%AB-(swords-to-plowshares)?utm_source=api"
  }
 ],
 "Command Tower": [
  {
   "id": "5d09a20e-ee6e-44f3-9e86-d35c10e00844",
   "name": "Command Tower",
   "set": "cc2",
   "set_name": "Commander Collection: Black",
   "collector_number": "8",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2022-01-28",
   "prices": {
    "usd": "3.24",
    "usd_foil": "7.65",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F247533%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/cc2/8/command-tower?utm_source=api"
  },
  {
   "id": "3beb6fa5-44db-4056-b8ec-42547aa5581f",
   "name": "Command Tower",
   "set": "cc1",
   "set_name": "Commander Collection: Green",
   "collector_number": "8",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2020-12-04",
   "prices": {
    "usd": "3.85",
    "usd_foil": "9.08",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F221311%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/cc1/8/command-tower?utm_source=api"
  },
  {
   "id": "7b2de1d7-0b13-423b-b0ca-31eb38b5b81f",
   "name": "Command Tower",
   "set": "c13",
   "set_name": "Commander 2013",
   "collector_number": "281",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "2003",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2013-11-01",
   "prices": {
    "usd": "0.34",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F72068%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/c13/281/command-tower?utm_source=api"
  },
  {
   "id": "952cb8cb-633c-468f-8ef5-54ff91ddfb22",
   "name": "Command Tower",
   "set": "pip",
   "set_name": "Fallout",
   "collector_number": "259",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": [
    "universesbeyond"
   ],
   "released_at": "2024-03-08",
   "prices": {
    "usd": "0.40",
    "usd_foil": "2.27",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F522978%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/pip/259/command-tower?utm_source=api"
  },
  {
   "id": "f460bca4-dfe0-4645-8feb-0b715ed3bd0e",
   "name": "Command Tower",
   "set": "pip",
   "set_name": "Fallout",
   "collector_number": "360",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "inverted"
   ],
   "border_color": "borderless",
   "full_art": false,
   "promo_types": [
    "universesbeyond"
   ],
   "released_at": "2024-03-08",
   "prices": {
    "usd": "11.41",
    "usd_foil": "14.74",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F523135%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/pip/360/command-tower?utm_source=api"
  },
  {
   "id": "f1bb7b31-9da7-4146-be80-0d5d1245ca48",
   "name": "Command Tower",
   "set": "pip",
   "set_name": "Fallout",
   "collector_number": "787",
   "lang": "en",
   "finishes": [
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": [
    "surgefoil",
    "universesbeyond"
   ],
   "released_at": "2024-03-08",
   "prices": {
    "usd": null,
    "usd_foil": "21.77",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F539230%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/pip/787/command-tower?utm_source=api"
  },
  {
   "id": "186ca552-40bd-4ca0-9c2a-e899c443643b",
   "name": "Command Tower",
   "set": "pip",
   "set_name": "Fallout",
   "collector_number": "888",
   "lang": "en",
   "finishes": [
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "inverted"
   ],
   "border_color": "borderless",
   "full_art": false,
   "promo_types": [
    "surgefoil",
    "universesbeyond"
   ],
   "released_at": "2024-03-08",
   "prices": {
    "usd": null,
    "usd_foil": "171.82",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F539236%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/pip/888/command-tower?utm_source=api"
  },
  {
   "id": "84b79453-bb88-4c23-8cdb-82ba57ea3bc5",
   "name": "Command Tower",
   "set": "brc",
   "set_name": "The Brothers' War Commander",
   "collector_number": "178",
   "lang": "en",
   "finishes": [
    "nonfoil"
   ],
   "frame": "1997",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2022-11-18",
   "prices": {
    "usd": "2.48",
    "usd_foil": null,
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F452276%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/brc/178/command-tower?utm_source=api"
  }
 ],
 "Path to Exile": [
  {
   "id": "90460227-6f34-4403-b2ef-d79f95f44790",
   "name": "Path to Exile",
   "set": "2x2",
   "set_name": "Double Masters 2022",
   "collector_number": "23",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2022-07-08",
   "prices": {
    "usd": "1.53",
    "usd_foil": "1.63",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F276469%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/2x2/23/path-to-exile?utm_source=api"
  },
  {
   "id": "bde60409-6b44-43ce-9441-af6020fe6355",
   "name": "Path to Exile",
   "set": "mma",
   "set_name": "Modern Masters",
   "collector_number": "25",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2003",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2013-06-07",
   "prices": {
    "usd": "1.74",
    "usd_foil": "2.33",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F68306%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/mma/25/path-to-exile?utm_source=api"
  },
  {
   "id": "e2e30b25-b710-4566-8b0f-56f6e390a446",
   "name": "Path to Exile",
   "set": "mar",
   "set_name": "Marvel Universe",
   "collector_number": "47",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "inverted"
   ],
   "border_color": "borderless",
   "full_art": true,
   "promo_types": [
    "sourcematerial",
    "universesbeyond"
   ],
   "released_at": "2026-06-26",
   "prices": {
    "usd": "3.89",
    "usd_foil": "15.96",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F697486%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/mar/47/path-to-exile?utm_source=api"
  },
  {
   "id": "3dfddf82-4dc7-4749-aa1c-d58cc6858cc0",
   "name": "Path to Exile",
   "set": "mar",
   "set_name": "Marvel Universe",
   "collector_number": "4",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "inverted"
   ],
   "border_color": "borderless",
   "full_art": true,
   "promo_types": [
    "sourcematerial",
    "universesbeyond",
    "boosterfun"
   ],
   "released_at": "2025-09-26",
   "prices": {
    "usd": "5.08",
    "usd_foil": "10.51",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F651371%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/mar/4/path-to-exile?utm_source=api"
  },
  {
   "id": "aa112736-7596-448a-be2f-0798acb3b2ee",
   "name": "Path to Exile",
   "set": "otp",
   "set_name": "Breaking News",
   "collector_number": "6",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "2015",
   "frame_effects": [
    "showcase"
   ],
   "border_color": "borderless",
   "full_art": false,
   "promo_types": [
    "boosterfun"
   ],
   "released_at": "2024-04-19",
   "prices": {
    "usd": "2.11",
    "usd_foil": "4.36",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F544245%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/otp/6/path-to-exile?utm_source=api"
  },
  {
   "id": "2ee3e42e-120c-468a-988d-4441b6025bbe",
   "name": "Path to Exile",
   "set": "tsr",
   "set_name": "Time Spiral Remastered",
   "collector_number": "299",
   "lang": "en",
   "finishes": [
    "nonfoil",
    "foil"
   ],
   "frame": "1997",
   "frame_effects": null,
   "border_color": "black",
   "full_art": false,
   "promo_types": null,
   "released_at": "2021-03-19",
   "prices": {
    "usd": "3.90",
    "usd_foil": "51.22",
    "usd_etched": null
   },
   "purchase_uris": {
    "tcgplayer": "https://partner.tcgplayer.com/c/4931599/1830156/21018?subId1=api&u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F233436%3Fpage%3D1"
   },
   "scryfall_uri": "https://scryfall.com/card/tsr/299/path-to-exile?utm_source=api"
  }
 ]
};

// Sabai Cards' search page rows for "Sol Ring" (data-page JSON), as served on 2026-12-08.
export const SABAI_SOLRING_ROWS = [
 {
  "id": 117250,
  "original_name": "Sol Ring",
  "name": "Sol Ring",
  "scryfall_id": "d1d8d32d-ebb2-46c2-b909-b7f71d33159e",
  "card_number": "233",
  "expansion": "Mystery Booster 2",
  "variation": "foil",
  "quantity": 1,
  "price": 2700,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 76517,
  "original_name": "Sol Ring",
  "name": "Sol Ring (1604 - Foil)",
  "scryfall_id": "65b145dd-8529-4bff-b381-b4be53f24b54",
  "card_number": "1604",
  "expansion": "Secret Lair",
  "variation": "regular",
  "quantity": 1,
  "price": 2550,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 76631,
  "original_name": "Sol Ring",
  "name": "Sol Ring (1604 - Non-Foil)",
  "scryfall_id": "65b145dd-8529-4bff-b381-b4be53f24b54",
  "card_number": "1604",
  "expansion": "Secret Lair",
  "variation": "regular",
  "quantity": 4,
  "price": 1800,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 70079,
  "original_name": "Sol Ring",
  "name": "Sol Ring (MagicFest Foil)",
  "scryfall_id": "e5ba8c01-b6f5-486d-b300-cbae2c2b5edf",
  "card_number": "001",
  "expansion": "Promotional",
  "variation": "regular",
  "quantity": 1,
  "price": 270,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 9817401,
  "original_name": "Sol Ring",
  "name": "Sol Ring (Surge Foil)",
  "scryfall_id": null,
  "card_number": "0499",
  "expansion": "Star Trek Commander",
  "variation": "foil",
  "quantity": 45,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 7844846,
  "original_name": "Sol Ring",
  "name": "Sol Ring (Bloomburrow Commander)",
  "scryfall_id": null,
  "card_number": "0129",
  "expansion": "Mystery Booster/The List",
  "variation": "regular",
  "quantity": 7,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 9816988,
  "original_name": "Sol Ring",
  "name": "Sol Ring",
  "scryfall_id": null,
  "card_number": "0499",
  "expansion": "Star Trek Commander",
  "variation": "regular",
  "quantity": 47,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 8600918,
  "original_name": "Sol Ring",
  "name": "Sol Ring",
  "scryfall_id": null,
  "card_number": "0286",
  "expansion": "Foundations Commander",
  "variation": "regular",
  "quantity": 59,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 12454,
  "original_name": "Sol Ring",
  "name": "Sol Ring",
  "scryfall_id": "b79cb394-eb91-4b3b-91d4-c6a0f723feb1",
  "card_number": "270",
  "expansion": "Commander 2014",
  "variation": "regular",
  "quantity": 4,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 54468,
  "original_name": "Sol Ring",
  "name": "Sol Ring (Commander 2018)",
  "scryfall_id": "1b3a4537-1d51-47ac-a12e-6b8d68f530e6",
  "card_number": "222",
  "expansion": "Mystery Booster/The List",
  "variation": "regular",
  "quantity": 1,
  "price": 90,
  "status": 1,
  "preorder_tag": null
 },
 {
  "id": 53667,
  "original_name": "Sol Ring",
  "name": "Sol Ring",
  "scryfall_id": "d1d8d32d-ebb2-46c2-b909-b7f71d33159e",
  "card_number": "233",
  "expansion": "Mystery Booster 2",
  "variation": "regular",
  "quantity": 0,
  "price": 120,
  "status": 1,
  "preorder_tag": null
 }
];
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#039;');
export const SABAI_SOLRING_HTML = `<!DOCTYPE html><html><body><div id="app" data-page="${attr(JSON.stringify({ component: 'Products', props: { filters: { search: 'Sol Ring' }, datas: { total: SABAI_SOLRING_ROWS.length, data: SABAI_SOLRING_ROWS } } }))}"></div></body></html>`;

const gimli = (o) => ({ name: 'Gimli of the Glittering Caves', lang: 'en', frame: '2015', border_color: 'black', full_art: false, promo_types: null,
  frame_effects: null, released_at: '2023-06-23', scryfall_uri: `https://scryfall.com/card/${o.set}/${o.collector_number}`, ...o });
export const GIMLI_SINGLES_PRINTS = [
  gimli({ id: '880ffa23-ed71-4f39-aa66-0953a1f20fe9', set: 'ltc', set_name: 'Tales of Middle-earth Commander', collector_number: '115', finishes: ['nonfoil', 'foil'],
    prices: { usd: '2.00', usd_foil: '5.00', usd_etched: null }, purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/1' } }),
  gimli({ id: '9c1d3f0e-0000-4000-8000-000000000400', set: 'ltc', set_name: 'Tales of Middle-earth Commander', collector_number: '400', finishes: ['nonfoil', 'foil'],
    frame_effects: ['extendedart'], prices: { usd: '24.00', usd_foil: '30.00', usd_etched: null }, purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/2' } }),
  // Not out yet: never a deal, whatever its price.
  gimli({ id: '9c1d3f0e-0000-4000-8000-000000000999', set: 'tfu', set_name: 'Future Commander', collector_number: '9', finishes: ['nonfoil'], released_at: '2099-01-01',
    prices: { usd: '50.00', usd_foil: null, usd_etched: null }, purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/9' } }),
];

export const SINGLES_PRINTS = { 'Gimli of the Glittering Caves': GIMLI_SINGLES_PRINTS, 'Sol Ring': SOLRING_PRINTS,
  ...Object.fromEntries(Object.entries(AU_PRINTS).map(([n, ps]) => [n, ps.map(p => ({ ...p, name: n }))])) };
