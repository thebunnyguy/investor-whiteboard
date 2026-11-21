# The format of a map

One map is one JSON object, sent with `wb map <file>` or `wb map -`.

```json
{
  "id": "business",
  "question": "What does Brightleaf sell, and who buys it?",
  "summary": "It sells packaged tea under one brand. Most goes to households through small shops.",
  "columns": ["The company", "What it sells", "How it reaches buyers", "Who buys"],
  "sources": [
    { "id": "ar25", "title": "Annual report 2025", "publisher": "Brightleaf Tea", "date": "2025-06-30", "url": "https://example.com/annual-report-2025", "type": "company" }
  ],
  "nodes": [
    { "id": "co", "label": "Brightleaf Tea", "kind": "company", "col": 0,
      "detail": "It does not grow tea. It blends leaves, packs them and puts its brand on them." },
    { "id": "packs", "label": "Everyday tea packs", "kind": "product", "col": 1,
      "sub": "Loose tea and tea bags for the home", "value": "71% of sales", "source": "ar25",
      "detail": "The ordinary packs people buy for home. This is where most of the money comes from." },
    { "id": "dist", "label": "Distributors", "kind": "channel", "col": 2,
      "detail": "Middlemen who carry the packs to thousands of small shops, and take a cut." },
    { "id": "homes", "label": "Households", "kind": "customer", "col": 3,
      "detail": "Families who buy a pack every few weeks and often stay with one brand for years." }
  ],
  "edges": [
    { "from": "co", "to": "packs", "label": "makes" },
    { "from": "packs", "to": "dist", "label": "sold through" },
    { "from": "dist", "to": "homes", "label": "through small shops" }
  ],
  "walkthrough": [
    { "title": "Start with the company", "focus": ["co"], "text": "Brightleaf blends and packs tea and sells it under its own name. It does not grow any." },
    { "title": "What is on the shelf", "focus": ["packs"], "text": "Everyday packs bring in about 71 of every 100 rupees." },
    { "title": "Getting it to shops", "focus": ["packs", "dist"], "text": "Local distributors carry the packs to small shops." },
    { "title": "Who buys", "focus": ["homes"], "text": "Most of it ends up in homes, where people buy the same brand again and again." }
  ]
}
```

(Brightleaf Tea is made up. All six of its maps are in `scripts/sample.json`, and `wb sample` draws them.)

## The map

| Field | Needed | What it is |
|---|---|---|
| `id` | yes | `business`, `money`, `supply`, `technology`, `competition` or `thesis` for the six base maps. Anything else (lowercase letters, digits, `-`) for an extra map. Sending a map with an `id` already on the board replaces it. |
| `title` | extra maps only | The name on the tab. Base maps have theirs. |
| `question` | yes | The one plain question this map answers. 120 characters or fewer. |
| `summary` | yes | The answer in one or two plain sentences. 240 characters or fewer. |
| `layout` | no | `"columns"` (the default) or `"hub"`. |
| `columns` | for columns | The name of each column, left to right, counting from 0. 30 characters or fewer each. |
| `sources` | when you cite | Documents this map's figures come from. A source defined on an earlier map can be cited by later ones. |
| `nodes` | yes | The boxes. 3 to 16; 12 or fewer reads best. |
| `edges` | yes | The links. |
| `walkthrough` | yes | 4 to 7 steps. |

## A box (`nodes`)

| Field | Needed | What it is |
|---|---|---|
| `id` | yes | Short, lowercase, unique in this map. |
| `label` | yes | The name on the box. 38 characters or fewer; two to five words is right. |
| `kind` | yes | What sort of thing it is (see below). It decides the colour and the small line above the label. |
| `col` | columns layout | Which column, counting from 0. |
| `center` | hub layout | `true` on exactly one box: the company. |
| `group` | hub layout | The name of the group this box sits in, such as "Direct rivals". |
| `sub` | no | One short line under the label. 72 characters or fewer. |
| `value` | no | One figure, such as "62 of every 100" or "Rs 1,400 crore". 28 characters or fewer. |
| `detail` | yes | One to three plain sentences shown when the box is clicked: what this is and why it matters. 20 to 440 characters. |
| `source` | with a `value` | The `id` of a source, or a list of them. |
| `basis` | no | `"reported"` (needs a source; the default when there is one), `"estimate"` (your own working), `"view"` (your judgement) or `"unverified"` (widely said, but you found no document that settles it; drawn dashed with "not confirmed"). A `value` with no source must be one of the last three. An estimate may also carry the `source` it was worked out from, and a box with no `value` may still cite a `source` for what its `detail` says. |
| `fact` | no | A short lowercase key, the same on every box that shows the same figure on different maps (`"fact": "sales-fy26"`). The checks compare boxes that share a key, or a label, and flag any that disagree. |

Kinds: `company`, `product`, `process`, `channel`, `asset`, `customer`, `supplier`, `input`, `partner`, `tech`, `revenue`, `profit`, `cash`, `strength`, `evidence`, `cost`, `competitor`, `substitute`, `entrant`, `risk`, `claim`, `pillar`, `signal`, `question`, `note`.

One more kind, `yours`, is the investor's own view. You never write it: `wb view add` creates it, and the tool carries it through every map and edit unchanged. If a map printed by `wb show` contains one, leave it as it is; whatever you send for it is ignored. Links may point at it by its id (`v1`).

## A link (`edges`)

| Field | Needed | What it is |
|---|---|---|
| `from`, `to` | yes | The `id`s of two boxes in this map. The arrow points at `to`. One link per pair. |
| `label` | no | A verb phrase. 32 characters or fewer. |
| `kind` | no | `flow` (the default: goods, services or work), `money`, `depends` (dashed blue: one needs the other), `competes` (red, no arrow), `supports` (green), `threatens` (dotted red). |
| `weight` | no | A share out of 100. It sets the line's thickness. Use it on every link of the Money flow map. |
| `detail` | no | A sentence shown when the link is clicked. |
| `source` | no | The `id` of a source, or a list. |
| `basis` | no | `"unverified"` for a relationship that is widely said to exist but that no document confirms. It is drawn dotted with a question mark. With a `source` a link counts as reported. |

A link normally goes to the next column, but it may point either way and may skip a column, in which case it is routed around the boxes in between. When several links leave one box (or arrive at one) with the same label, the board writes the label once.

## A walk-through step (`walkthrough`)

| Field | Needed | What it is |
|---|---|---|
| `text` | yes | What happens at this step, in one or two plain sentences. 20 to 340 characters. |
| `focus` | yes | The `id`s of the boxes this step is about. They are highlighted and the view moves to them. |
| `title` | no | A few words. 60 characters or fewer. |

## A source (`sources`)

| Field | Needed | What it is |
|---|---|---|
| `id` | yes | Short and lowercase. One id per document, for ever: a new report gets a new id. The tool refuses an id that already means another document. |
| `title` | yes | What the document is: "Annual report 2025-26", "Results for the quarter to September 2026". |
| `type` | yes | `filing` (lodged with a regulator: a 10-K, a 10-Q), `company` (its own annual report, results release, presentation or call), `exchange` (a stock-exchange filing or page), `data` (a recognised data site: Screener for Indian companies), `news`, or `other`. Left out, it is filled in only for sites the tool knows (sec.gov, bseindia.com, nseindia.com, screener.in and the large news sites). |
| `url` | when there is one | Must start with `http://` or `https://`. |
| `publisher`, `date` | yes, when known | The date of the document, `YYYY-MM-DD` or a year. The board uses it to say how old each fact is. |

List a page as a source only if you opened it. A money figure (kinds `revenue`, `cost`, `profit`, `cash`, and the total-sales box on the Money map) must cite at least one `filing`, `company`, `exchange` or `data` source. News can sit beside it, never alone. Where to find these: [sources.md](sources.md).

## An edit (`wb edit -`)

Changes part of a map that is already drawn. Name only what changes; everything else, including where each box sits, stays as it is.

```json
{ "map": "supply",
  "nodes": {
    "add":    [ { "id": "coop", "label": "Grower co-operatives", "kind": "supplier", "col": 1, "basis": "unverified", "detail": "Said to supply a small share of leaf. No document confirms it." } ],
    "update": [ { "id": "auction", "value": "About 55% of leaf", "basis": "estimate" } ],
    "remove": [ "printers" ]
  },
  "edges": {
    "add":    [ { "from": "leaf", "to": "coop", "label": "bought from", "basis": "unverified" } ],
    "update": [ { "from": "leaf", "to": "auction", "label": "mostly bought at" } ],
    "remove": [ { "from": "packmat", "to": "printers" } ]
  },
  "steps":   [ { "step": 5, "text": "The weak point is still the one auction region, now for about 55 of every 100 kilos." } ],
  "summary": "Tea comes from estates, auctions and a few co-operatives...",
  "sources": [ { "id": "q2fy26", "title": "...", "type": "company", "date": "2025-11-10", "url": "https://..." } ] }
```

- `nodes.update` and `edges.update` take the fields that change. A field set to `null` is cleared.
- Removing a box removes its links and takes it out of the walk-through.
- `steps` rewrites single walk-through steps, counted from 1. `walkthrough` replaces the whole walk-through. `question`, `summary` and `columns` may be given too.
- **When a figure changes, change the words that quote it** (`summary`, `steps`) in the same edit. The tool refuses an edit that leaves the old figure in the text.
- The investor's own view (`v1`, ...) cannot be updated or removed here. Links to it can be added, changed and removed.
- The answer is one line saying what changed, plus anything the checks found. The earlier version is kept: `wb undo supply` goes back.

## An answer (`wb answer -`)

Pins the answer to a question on the board, under the map, tied to the box or link it is about.

```json
{ "text": "Most good leaf in that region is sold through one auction house, so Brightleaf buys where the tea is. That makes it cheap to buy and risky to rely on.",
  "example": "Like a town with one wholesale vegetable market: every shop buys there, whatever it thinks of the prices.",
  "points": [ "About 60 of every 100 kilos come from it", "A bad monsoon there hits everyone at once" ],
  "sources": [ "ar25" ] }
```

| Field | Needed | What it is |
|---|---|---|
| `text` | yes | Two to four plain sentences. 700 characters or fewer. The first sentence answers the question. |
| `example` | no, but nearly always worth it | One comparison chosen for this investor. 420 characters or fewer. |
| `points` | no | Up to four short lines, 170 characters each. |
| `sources` | no | Ids of sources already on the board. |
| `to` | no | The question's id (`q3`). Left out, it answers the question you were just given. |
| `map`, `about` | no | Where to pin it: `"about": { "node": "auction" }` or `{ "edge": "leaf>auction" }`. Left out, it goes where the question was asked. |
| `pin` | no | `false` answers in the board's "Asked" list without pinning a note. |

With no question waiting, `wb answer -` with a `"q"` field pins an explanation the investor asked for in the chat instead.

## A reconciliation (`wb reconcile -`)

Brings one new document into a board that is already drawn. Applied as a whole or not at all.

```json
{ "disclosure": { "id": "ar26", "title": "Annual report 2026", "publisher": "Brightleaf Tea", "date": "2026-06-30", "url": "https://...", "type": "company" },
  "headline": "Tea got dearer: buying and packing it now takes 64 of every 100 rupees, and profit fell to 7.",
  "changes": [
    { "map": "money", "node": "c-tea",  "value": "64 of every 100", "why": "Leaf prices rose and were not passed on." },
    { "map": "money", "node": "profit", "value": "7 of every 100",  "why": "What is left nearly halved.", "material": true }
  ],
  "confirmed": [ "money/r-packs", "business/packs" ],
  "edits": [ { "map": "money", "summary": "About 64 goes on buying tea and packing...", "steps": [ { "step": 2, "text": "..." } ],
               "edges": { "update": [ { "from": "sales", "to": "c-tea", "weight": 64 } ] } } ],
  "views": [ { "id": "v1", "standing": "supported", "note": "Profit fell from 12 to 7 of every 100, in line with the squeeze you expected." } ] }
```

| Field | Needed | What it is |
|---|---|---|
| `disclosure` | yes | The new document, written like a source, with its `date`. It becomes a source on the board. |
| `headline` | yes | One sentence: what is materially different for someone who owns the company. 260 characters or fewer. |
| `changes` | when figures move | One entry per box: `map`, `node`, the new `value` (and `detail`, `sub`, `label`, `kind` or `basis` if they change), and `why`: one plain line. The new figure cites the disclosure unless you give a `source`. `"material": true` puts it in the short report; a figure that moves by a tenth or more is material whether or not you say so; `"material": false` keeps a routine update out. |
| `confirmed` | when you checked | `"map/node"` for each figure you looked at again that still holds. The disclosure is added to its sources. |
| `edits` | when the picture changes | Edits as above, each with its `map`: new boxes and links, changed link weights, and the `summary` and `steps` that quote a changed figure. |
| `numbers` | when the document has them | New readings for the numbers table, written as under "The numbers table" below (`[{ "id": "margin-q", "points": [{ "period": "2025-06", "value": 10.2 }] }]`). A reading with no `source` cites the disclosure. Every line being watched is then tested again, and the report says which moved. |
| `views` | one for each view the investor holds | `id`, `standing` (`supported`, `mixed`, `contradicted` or `untested`) and a `note` of one or two plain sentences on what this document means for it. If it has no bearing, keep the standing and say so. The tool refuses the reconciliation until each view is addressed, and never changes the view's own words. |

What comes back is the short report: the headline, each material change as "was, to now" with its why, how many smaller changes, how many figures were confirmed, how many were **not looked at this time**, and where each of the investor's views now stands. Use those lines when you tell the investor.

## The numbers table

`wb numbers -` puts figures in as numbers. The tool's own sums use nothing else.

```json
{ "sources": [ { "id": "px", "title": "Closing price, 1 July 2025", "publisher": "Sample Exchange", "date": "2025-07-01", "url": "https://...", "type": "exchange" } ],
  "figures": [
    { "id": "sales", "unit": "Rs crore", "every": "year",
      "points": [ { "period": "2024-03", "value": 2180, "source": ["ar25"] }, { "period": "2025-03", "value": 2400, "source": ["ar25"] } ] },
    { "id": "price", "unit": "Rs", "every": "point", "points": [ { "period": "2025-07-01", "value": 480, "source": ["px"] } ] },
    { "id": "shares", "unit": "crore", "every": "point", "points": [ { "period": "2025-03-31", "value": 12.5, "source": ["ar25"] } ] },
    { "id": "margin-q", "name": "Profit per 100 of sales, each quarter", "unit": "of every 100", "every": "quarter",
      "points": [ { "period": "2025-03", "value": 10.8, "source": ["q4"] } ] } ] }
```

| Field | Needed | What it is |
|---|---|---|
| `id` | yes | The series. `wb numbers --ids` lists the ones the sums look for by name; they must mean exactly what that list says. Any other id is yours to choose. |
| `name` | for an id of your own | What the number is, in plain words. 60 characters or fewer. |
| `unit` | yes, the first time | One money unit for the whole table, written as currency then scale: `"Rs crore"`, `"$ million"`. `price` is in the currency alone (`"Rs"`), `shares` in the scale alone (`"crore"`), so that price times shares comes out in the money unit. Anything else says what it is: `"%"`, `"of every 100"`, `"days"`. |
| `every` | yes, the first time | `year`, `half`, `quarter`, or `point` (a level on a date: cash, loans, a share price). A named series has a fixed rhythm; quarterly sales go under an id of their own (`sales-q`). |
| `points[].period` | yes | The month the period **ended**, `YYYY-MM`. For a `point`, the date, `YYYY-MM-DD`. A twelve-month total to a month that is not the year-end goes in the yearly series under that month. |
| `points[].value` | yes | A plain number in the series' unit. No commas, no unit, no "about". |
| `points[].source` | yes, unless an estimate | Ids of documents on the board or in this file's `sources`. A named money figure cannot rest on news alone. |
| `points[].basis`, `note` | for your own working | `"basis": "estimate"` with a `note` saying how you worked it out. |

Sending a period again with a different value restates it; what it said before is kept. `wb numbers` prints the table.

## A line to watch

```bash
wb line add margin-q --below 11 --for 2 --box s-margin --means "Dearer tea is being absorbed, not passed on."
wb line add margin-q --below 9 --for 2 --theirs "If it keeps less than 9 for two quarters, my reason for owning it is gone."
```

| Option | What it is |
|---|---|
| the series | An id in the numbers table. Put its readings in first. |
| `--below N` or `--above N` | Which side of the line matters, and the level, in the series' unit. |
| `--for N` | How many readings in a row it takes. Default 1. |
| `--box <id>` | The `signal` box it belongs to. The box then shows where the line stands. One line to a box. |
| `--means "<...>"` | For a line you suggest: what crossing it would say about the idea. One plain sentence. |
| `--theirs "<their words>"` | For the investor's own line. It is then theirs: only they change or drop it. |

`wb line` lists every line with where it stands: **clear**, **close** (within a tenth of the level, or part-way through the run), **crossed**, or **not enough data** (no readings, too few, or one missing in the run).

## Assumptions for the price map

`wb price -` sets them and draws the map. `wb price` alone works it out again.

```json
{ "assume": {
    "method": "business",
    "return": { "value": 12, "why": "A common yardstick for a share in this market, a little above what a safe deposit pays." },
    "years":  { "value": 10, "why": "Long enough to cover a full cycle of tea prices." },
    "after":  { "value": 5,  "why": "About how fast the whole economy grows in money terms." },
    "margin": { "value": 16, "why": "What it kept in the year to March 2025." },
    "tax":    { "value": 25, "why": "The standard company tax rate." },
    "invest": { "value": 40, "why": "Over three years it put in about Rs 40 for each Rs 100 of new yearly sales." },
    "growth": { "value": 10, "why": "Its own growth over the last three years." } },
  "peers": [ { "name": "Harbour Tea", "multiple": 26, "growth": 7, "source": ["ht25"] } ] }
```

| Assumption | What it is |
|---|---|
| `method` | `"business"` for most companies. `"lender"` for banks, insurers and others whose raw material is money. |
| `return` | What an owner needs to earn each year, per cent. Nothing is assumed for you. |
| `years` | How many years of faster growth before it slows. |
| `after` | Growth each year after that, per cent. At least one point below `return`. |
| `margin` | (business) Profit from running the business, after wear and tear and before interest and tax, kept from each 100 of sales. |
| `tax` | (business) Tax on that profit, per cent. |
| `invest` | (business) What it must put in (equipment, product-building, stock and money owed by customers) for every 100 of new yearly sales. |
| `earns` | (lender) Profit after tax on each 100 of shareholders' funds. |
| `growth` | Optional. Growth to hold fixed, so the map can also show the profit it must then keep, and how long it must last. |

Write percentages as numbers: 12, not 0.12. Each needs a `why`. One the investor stated is `{ "value": 15, "theirs": "<their words>" }` and is then theirs. `peers` is optional: up to five rivals, each with its price as a multiple of yearly profit, its growth beside it, and a source.

What the tool works out: the growth the price needs under these assumptions; with `growth` held, the profit it must keep and the years it must last; how far the answer moves when each assumption is nudged one step, biggest first. It reports "no answer in range" when none exists. It never gives a value for a share.

## Debt

```json
{ "unit": "Rs crore", "asOf": "2025-03", "source": ["ar25"], "lines": 100,
  "due": [ { "by": "2025-09", "amount": 200, "what": "Bank loans" }, { "by": "2027-03", "amount": 300 } ] }
```

`asOf` is the balance sheet date. `due` is each repayment and the month it must be made by: up to six, nearest first, with everything later in the last one. `lines` is bank lines agreed but not used. `source` is where the dates come from, usually the notes to the annual accounts. The numbers table needs `cash` at that date, and `cash-ops` and `capex` for the last year.

## What the tool refuses

It refuses numbers with no unit, period or source; a series in two units; a named series at the wrong rhythm; a line on a series that isn't in the table; an assumption with no reason; and any attempt to write, edit or undo a map it draws itself (`cash`, `price`, `debt`).

It refuses a map, and says why, when: a label or text is too long; a box has no `detail`; a `kind` is unknown; a link points at a box that isn't there or repeats a pair; a figure has no source and isn't marked as an estimate; a money figure rests only on news; a source that is cited isn't defined, doesn't say what `type` it is, or reuses the id of another document; a figure changes but the summary or a walk-through step still quotes the old one; the walk-through has fewer than 4 or more than 7 steps, or a step's `focus` names a missing box; a base map lacks the boxes it needs (for example a Business map with no `customer`).

It warns, but still draws, when: there are more than 12 boxes; a box isn't linked to anything; a finance word (EBITDA, capex, moat and the like) is used without explaining it; `columns` is missing; the Money flow map has no weights; a source has no date, or its stated `type` doesn't match the site it is on.

After every change it also reports what its checks found across the whole board: the same figure with two different values on two maps, money into or out of total sales that doesn't add up to about 100, a thesis point with nothing for or against it. Those are shown to the investor too (under **Checks**), so fix them or say why they are right.
