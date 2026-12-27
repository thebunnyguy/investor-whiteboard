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
| `type` | yes | `filing` (lodged with a regulator: a 10-K, a 10-Q), `company` (its own annual report, results release, presentation or call), `exchange` (a stock-exchange filing or page), `data` (a recognised data site: Screener for Indian companies), `official` (a central bank, ministry, tax office or regulator speaking for itself: the source for what happens outside the company), `news`, or `other`. Left out, it is filled in only for sites the tool knows (sec.gov, bseindia.com, nseindia.com, screener.in, government sites and the large news sites). |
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
    "update": [ { "from": "leaf", "to": "auction", "label": "mostly bought at" } ]
  },
  "steps":   [ { "step": 5, "text": "The weak point is still the one auction region, now for about 55 of every 100 kilos." } ],
  "summary": "Tea comes from estates, auctions and a few co-operatives...",
  "sources": [ { "id": "q2fy26", "title": "Results for July to September 2025", "publisher": "Brightleaf Tea", "type": "company", "date": "2025-11-10", "url": "https://..." } ] }
```

- `nodes.update` and `edges.update` take the fields that change. A field set to `null` is cleared.
- Removing a box removes its links and takes it out of the walk-through, so its links are not listed again. A link on its own is removed with `"edges": { "remove": [ { "from": "packmat", "to": "printers" } ] }`.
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
  "edits": [ { "map": "money", "summary": "Of every 100 rupees of sales, about 64 now goes on buying tea and packing it, and 7 is left as profit.", "steps": [ { "step": 2, "text": "Buying tea and packing it is the biggest cost by far. It now takes 64 of every 100 rupees of sales." } ],
               "edges": { "update": [ { "from": "sales", "to": "c-tea", "weight": 64 } ] } } ],
  "promises": { "results": [ { "id": "p1", "happened": "done", "on": "2026-05", "result": "the plant shipped its first boxes" } ] },
  "forces": { "update": [ { "id": "f2", "now": "The rupee has lost about six per cent against the dollar in a year." } ] },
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
| `promises` | when promises are on the board, or it makes a new one | What the document says about them, written as under "Promises" below: `results`, `moved`, `add`. Anything with no `source` cites the disclosure. A promise about a number is settled by `numbers`, not here. |
| `forces` | when something outside has changed | Written as under "Outside forces" below: `update`, `add`, `remove`. A force may touch a box or a link that `edits` adds or changes in the same go. |
| `views` | one for each view the investor holds | `id`, `standing` (`supported`, `mixed`, `contradicted` or `untested`) and a `note` of one or two plain sentences on what this document means for it. If it has no bearing, keep the standing and say so. The tool refuses the reconciliation until each view is addressed, and never changes the view's own words. |

What comes back is the short report: the headline, each material change as "was, to now" with its why, how many smaller changes, how many figures were confirmed, how many were **not looked at this time**, which lines and promises moved, what changed outside the company, and where each of the investor's views now stands. Use those lines when you tell the investor.

## The numbers table

`wb numbers -` puts figures in as numbers. The tool's own sums use nothing else.

```json
{ "sources": [ { "id": "px", "title": "Closing price, 1 July 2025", "publisher": "Sample Exchange", "date": "2025-07-01", "url": "https://...", "type": "exchange" },
               { "id": "q4", "title": "Results for January to March 2025", "publisher": "Brightleaf Tea", "date": "2025-05-20", "url": "https://...", "type": "company" } ],
  "figures": [
    { "id": "sales", "unit": "Rs crore", "every": "year",
      "points": [ { "period": "2022-03", "value": 1800, "source": ["ar25"] }, { "period": "2023-03", "value": 1960, "source": ["ar25"] },
                  { "period": "2024-03", "value": 2180, "source": ["ar25"] }, { "period": "2025-03", "value": 2400, "source": ["ar25"] } ] },
    { "id": "op-profit", "unit": "Rs crore", "every": "year", "points": [ { "period": "2025-03", "value": 384, "source": ["ar25"] } ] },
    { "id": "profit", "unit": "Rs crore", "every": "year", "points": [ { "period": "2025-03", "value": 288, "source": ["ar25"] } ] },
    { "id": "cash-ops", "unit": "Rs crore", "every": "year", "points": [ { "period": "2025-03", "value": 300, "source": ["ar25"] } ] },
    { "id": "capex", "unit": "Rs crore", "every": "year", "points": [ { "period": "2025-03", "value": 120, "source": ["ar25"] } ] },
    { "id": "cash", "unit": "Rs crore", "every": "point", "points": [ { "period": "2025-03-31", "value": 300, "source": ["ar25"] } ] },
    { "id": "debt", "unit": "Rs crore", "every": "point", "points": [ { "period": "2025-03-31", "value": 150, "source": ["ar25"], "note": "Lease debts of Rs 40 crore are in this." } ] },
    { "id": "price", "unit": "Rs", "every": "point", "points": [ { "period": "2025-07-01", "value": 480, "source": ["px"] } ] },
    { "id": "shares", "unit": "crore", "every": "point", "points": [ { "period": "2025-03-31", "value": 12.5, "source": ["ar25"] } ] },
    { "id": "margin-q", "name": "Profit per 100 of sales, each quarter", "unit": "of every 100", "every": "quarter",
      "points": [ { "period": "2025-03", "value": 10.8, "source": ["q4"] } ] } ] }
```

| Field | Needed | What it is |
|---|---|---|
| `id` | yes | The series. `wb numbers --ids` lists the ones the sums look for by name; they must mean exactly what that list says. Any other id is yours to choose. |
| `name` | for an id of your own | What the number is, in plain words. 60 characters or fewer. |
| `unit` | yes, the first time | One money unit for the whole table, written as currency then scale: `"Rs crore"`, `"$ million"`. `price` is in the currency alone (`"Rs"`), `shares` in the scale alone (`"crore"`), so that price times shares comes out in the money unit. For `shares`, use the count that includes those already promised to staff and lenders, where the company reports one, and say so in the `note`. Anything else says what it is: `"%"`, `"of every 100"`, `"days"`. |
| `every` | yes, the first time | `year`, `half`, `quarter`, or `point` (a level on a date: cash, loans, a share price). A named series has a fixed rhythm; quarterly sales go under an id of their own (`sales-q`). |
| `points[].period` | yes | The month the period **ended**, `YYYY-MM`. For a `point`, the date, `YYYY-MM-DD`. It must be over: a forecast is not a reading. A twelve-month total to a month that is not the year-end goes in the yearly series under that month: add one when the last year-end is more than six months old, so the sums do not start from an old year. The tool knows it by its month and never counts it as a financial year. |
| `points[].value` | yes | A plain number in the series' unit. No commas, no unit, no "about". Money that went out (`capex`, `dividends`, `buybacks`, `acquisitions`, `debt-repaid`, `interest-paid`) is a plain amount with no minus sign, however the cash-flow statement prints it. |
| `points[].source` | yes, unless an estimate | Ids of documents on the board or in this file's `sources`. A named money figure cannot rest on news alone. |
| `points[].basis`, `note` | for your own working | `"basis": "estimate"` with a `note` saying how you worked it out. |

Sending a period again with a different value restates it; what it said before is kept. `wb numbers` prints the table.

A reading that was put in by mistake is taken out with `drop`, in the same command: `{ "drop": [ { "id": "dividends", "period": "2025-03", "why": "This was the half-year figure." } ] }`. Leave `period` out to take the whole series, which the tool allows only when no line or promise is tested on it. What was taken out, and why, is kept.

The named series mean exactly what `wb numbers --ids` says. Four are easy to get wrong:

- `sales` is what customers paid. It is not "total income", which also counts interest the company earned.
- `op-profit` leaves out interest and gains on the company's own cash. The cash is counted separately, so its income here would be counted twice.
- `cash` includes deposits and investments it could sell quickly. `debt` is all borrowings; count lease debts where the balance sheet shows them, and say so in the `note`.
- `interest-paid` is the interest it paid in the year, where the accounts show that apart from cash from running the business (Indian accounts do). The Profit to cash and Debt maps take it off. American accounts have already taken it off that cash: leave it out there.
- `book` (a lender's shareholders' funds) must be dated at the end of the same period as the newest `profit`, within a quarter.
- A day must exist (no 31 February), `price`, `shares` and `market-value` must be above zero, and `cash`, `debt` and `sales` cannot be below it.
- Every named money figure is in the one money unit. A figure in another unit is refused, not converted.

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
    "invest": { "value": 40, "why": "Over three years it put in about Rs 40, beyond replacing what wore out, for each Rs 100 of new yearly sales." },
    "growth": { "value": 10, "why": "Its own growth over the last three years." } },
  "peers": [ { "name": "Harbour Tea", "multiple": 26, "growth": 7, "source": ["ht25"] } ],
  "sources": [ { "id": "ht25", "title": "Harbour Tea annual report 2025", "publisher": "Harbour Tea", "date": "2025-06-20", "url": "https://...", "type": "company" } ] }
```

| Assumption | What it is |
|---|---|
| `method` | `"business"` for most companies. `"lender"` for banks, insurers and others whose raw material is money. |
| `return` | What an owner needs to earn each year, per cent. Nothing is assumed for you. |
| `years` | How many years of faster growth before it slows. A whole number. |
| `after` | Growth each year after that, per cent. At least one point below `return`. |
| `margin` | (business) Profit from running the business, after wear and tear and before interest and tax, kept from each 100 of sales. Leave out interest and gains on its own cash. |
| `tax` | (business) Tax on that profit, per cent. |
| `invest` | (business) What it must put in **beyond replacing what wears out**, for every 100 of new yearly sales: spending on equipment and product-building less the wear-and-tear charge, plus the rise in stock and in money owed by customers, divided by the rise in yearly sales. Wear and tear is already off in `margin`, so counting all the spending would take it off twice. |
| `earns` | (lender) Profit after tax on each 100 of shareholders' funds, counted on the funds at the end of the year, as "what it earns today" is. The numbers table needs `book` at the end of the same period as the profit. A number set above or below what it earns today moves its starting profit in step, and the map says what that profit is. It must be above `after`. |
| `growth` | Optional. Growth to hold fixed, so the map can also show the profit it must then keep, and how long it must last. |

Write percentages as numbers: 12, not 0.12. Each needs a `why`. One the investor stated is `{ "value": 15, "theirs": "<their words>" }` and is then theirs. `peers` is optional: up to five rivals, each with its price as a multiple of yearly profit, its growth beside it, and a source.

What the tool works out: the growth the price needs under these assumptions; with `growth` held, the profit it must keep and the years it must last (none, when the price is earned without them); how far the answer moves when each assumption is nudged one modest step, biggest first. The answer is not always one rate, and the tool never forces it into one. It says so when the price needs no growth (and how much the business could shrink, and what growth is still assumed after those years), when no rate of growth earns it (and where the sum is highest), or when it is earned only up to a rate or between two. Those last happen when growing costs more than it brings back, and the tool gives the reason: what each 100 put into growing brings back a year, against what an owner needs. When sales shrink, nothing that was put in earlier is handed back. After the years of faster growth the business is assumed to carry on for ever at the `after` rate, keeping and putting in the same as before. It says what the price needs, not what a share is worth.

A lender is followed through its own balance sheet. Its funds at each year end are that year's profit over what it earns on each 100 of them, and each year it pays out its profit less the rise in its funds. So a lender that earns enough is worth more the faster it grows, at every rate, and one that earns too little is worth less. New funds are taken to earn from the year they are added, which is a little kind to fast growth. `book` is read on the day its profit year ended, or on the nearest day within three months. When what it earns on each 100 is changed, the profit its growth is counted from moves with it, and the map says from which.

A what-if on `growth` changes only the rate held fixed, so it is answered with the profit the business would then have to keep, not with a growth rate.

## Three cases

`wb value -` sets them and draws "What it could be worth". `wb value` alone works it out again. The assumptions for the price map come first: the three cases share them.

```json
{ "cases": {
    "careful": { "growth": 5,  "margin": 13, "why": "Dear leaf keeps eating into what it keeps, as it did in the last two years." },
    "middle":  { "growth": 9,  "why": "A little below the 10% a year it has managed over three years." },
    "hopeful": { "growth": 13, "margin": 17, "why": "The cafes work, and more people move to dearer tea." } },
  "room": { "value": 25, "theirs": "I only act with a quarter to spare." } }
```

| Field | Needed | What it is |
|---|---|---|
| `cases` | all three, the first time | `careful`, `middle` and `hopeful`. After that, send only the one that changes. |
| `growth` | in every case | How fast sales grow each year in this case (for a lender, profit). |
| `years`, `after`, `margin`, `tax`, `invest`, `earns` | no | Whatever else is different in this case, with the meanings in the table above. Left out, the price map's own number is used. |
| `why` | for a case you write | What would have to happen for it to go this way. One plain sentence, 200 characters or fewer. |
| `theirs` | for a case the investor described | Their words, in place of `why`. Only they change it after that. |
| `room` | only when they say it | How far, out of every 100, today's price must sit below what a case comes to before they would call it enough. Needs their words. `{ "value": null, "theirs": "..." }` drops it. |

A case cannot change `return`: what an owner needs to earn is about the owner, not the business. A number the investor set themselves on the price map stays in the middle case; vary it in the other two. The three must come out in order, careful lowest.

What the tool works out, for each case: what the business comes to today, less its loans and plus its cash, over the number of shares (for a lender, what its shareholders can be paid); how far today's price sits below or above that; and how much of it is earned only after the years of faster growth. For the middle case it also says which assumption the answer leans on most, and what one point more or less on `return` would do to it: `return` is the same in all three cases, so the range leaves that out. A case in which sales shrink gets nothing back from what was put in earlier, and for a lender a case that changes `earns` changes its profit in step. If growing faster makes it worth less under these assumptions, the tool says why, and the cases must then differ in more than growth. What a case comes to is rounded to three digits, which is as many as an estimate like this can carry; the steps on the way to it, and the share price, are shown as they are. Without `price` and `shares` the range is for the whole company. If the loans come to more than the business and its cash, or the business itself comes to less than nothing, that case comes to "nothing left", and the box says which.

## Debt

```json
{ "unit": "Rs crore", "asOf": "2025-03", "source": ["ar25"], "lines": 100,
  "due": [ { "by": "2025-09", "amount": 40, "what": "Bank loans" }, { "by": "2027-03", "amount": 70, "what": "Bonds" } ],
  "other": { "amount": 40, "what": "Lease debts" } }
```

`asOf` is the balance sheet date. `due` is each repayment and the month it must be made by: up to six, nearest first, with everything later in the last one. When two fall due in the same month, give each a `what`: that is how the map tells them apart. `other` is optional: what it owes with no single date to repay by, such as lease debts. It is named beside the loans and not set against cash, and it lets the map and `debt` in the numbers table agree. `lines` is bank lines agreed but not used. `source` is where the dates come from, usually the notes to the annual accounts. The numbers table needs `cash` at that date (not an older one), and `cash-ops` and `capex` for the last year; `interest-paid` is taken off too when it is there. Without `cash-ops`, a loan the cash does not cover is marked "not known yet", because the business may well be able to pay it. Keep `debt` in the numbers table at the same date as this map: the checks set the two side by side on that day, and say when one is newer than the other.

## Promises

`wb promises -` records them and draws "Promises kept". `wb promises` alone shows how each stands today: dates pass, so that can change by itself. Send only the parts you need.

```json
{ "sources": [ { "id": "call24", "title": "Results call, May 2024", "publisher": "Brightleaf Tea", "date": "2024-05-20", "url": "https://...", "type": "company" },
               { "id": "call25", "title": "Results call, May 2025", "publisher": "Brightleaf Tea", "date": "2025-05-21", "url": "https://...", "type": "company" } ],
  "add": [
    { "label": "New packing plant running", "what": "Have the new packing plant working and shipping.",
      "who": "the chief executive", "said": "2024-05-20", "by": "2025-12", "quote": "The plant will be shipping by December next year.", "source": ["call24"],
      "moved": [ { "to": "2027-03", "said": "2025-05-21", "why": "The machines came late.", "source": ["call25"] } ] },
    { "label": "Sales past Rs 2,700 crore", "what": "Take yearly sales past Rs 2,700 crore.",
      "said": "2024-05-20", "by": "2026-03", "source": ["call24"], "test": { "measure": "sales", "atLeast": 2700 } },
    { "label": "Iced tea in every state", "what": "Sell its iced tea in every state of the country.",
      "said": "2025-05-21", "by": "2026-06", "source": ["call25"] },
    { "label": "A tea room in London", "what": "Open its first tea room outside the country, in London.",
      "said": "2025-05-21", "by": "2027-12", "source": ["call25"] } ] }
```

Later, with each promise's `id`:

```json
{ "sources": [ { "id": "h1fy27", "title": "Half-year results, November 2026", "publisher": "Brightleaf Tea", "date": "2026-11-12", "url": "https://...", "type": "company" } ],
  "moved":   [ { "id": "p1", "to": "2027-09", "said": "2026-11-12", "why": "The licence has not come through.", "source": ["h1fy27"] } ],
  "results": [ { "id": "p3", "happened": "done", "on": "2026-10", "result": "on sale in every state", "source": ["h1fy27"] } ],
  "remove":  [ { "id": "p4", "why": "This was said by another company." } ] }
```

| Field | Needed | What it is |
|---|---|---|
| `add[].label`, `what` | yes | A short name (38 characters or fewer), and what was promised in one plain sentence. |
| `add[].said`, `by` | yes | When it was said, and the month it was promised for (`YYYY-MM`). `by` is never rewritten afterwards. |
| `add[].source` | yes | The document it was said in. The company's own words are best; the tool warns when it rests only on news. |
| `add[].quote`, `who` | when you have them | Their exact words (300 characters or fewer), and who said them, such as `"the finance chief"`. |
| `add[].test` | for a promise about a number | `measure` is a series in the numbers table, and `atLeast` or `atMost` the level, in its unit. `by`, and any later date it moves to, must be a month that series is reported for. `"when": "by"` means reaching the level in any period up to that date is enough ("cross Rs 900 crore a quarter within two quarters"), and every period up to it must be in the table before it can be called not kept; left out, the reading for that date itself decides (a year's sales). |
| `moved` | when they gave a later date | `to`, when it was `said`, `why` (their reason) and the `source`. Inside `add` when you already know it; with the promise's `id` when you learn it later. |
| `results`, or `add[].outcome` | when it is known | `happened`: `done`, `missed` (the date came and it was not done; partly done counts as this), `putoff` (they put it off and gave no new date, before or after the date) or `dropped` (they gave it up). `on`: when. `result`: a few words on what came of it, such as `"31 of the 40 were open"` (60 characters or fewer). `note`: the reason, if one was given. A promise that was put off shows as pushed back; when it is finally done, send `done` and it becomes kept late. `done` and `missed` are not for a promise with a `test`: the number settles that, so put the reading in. |
| `remove` | for your own mistake only | A promise that was not kept stays on the record. The tool cannot know a mistake from a miss. So it warns when the promise had slipped, and gives every one taken off a box of its own on the map: what it was, how it stood, and your reason word for word. The right one can go in under `add` in the same go. |

The tool judges each one by the date **first** given: kept on time; kept, but late; pushed back; not kept; dropped; not due yet; just fallen due (the first two months after the date); or date passed, no word found (more than two months past it with nothing recorded), which is a question still open and never counted among those that slipped. A promise that was pushed back stays pushed back when its new date passes as well, and the board then asks what happened. A promise with a `test` is settled by the number, whatever anyone says about it: by the reported readings of full periods since it was made. A level reached after the first date counts as kept late from the month it was reached, but only when the reading for the first date is in the table and fell short; if that reading is missing, the tool says so and does not guess, and never calls it not kept. One they gave up or put off stands as that, with the figure beside it, unless the figure got there or had already fallen short on its date. A level that can be read on any day settles nothing until the month it was promised for is over. An estimate settles nothing, and nor do the latest twelve months to a month that is not a year end. "Kept on time" is counted only among promises whose outcome is known. Up to 20 promises; the map shows six. Its walk-through names as many of those that slipped as fit and says how many more there are, and the record box and the board list them all.

## Outside forces

`wb forces -` records them, draws "Outside forces", and labels every box and link they touch. `wb forces` alone lists them. Send only the parts you need.

```json
{ "sources": [ { "id": "order25", "title": "Order on import taxes, April 2025", "publisher": "United States government", "date": "2025-04-02", "url": "https://...", "type": "official" } ],
  "add": [
    { "kind": "tariffs", "label": "US tax on imported tea", "now": "The United States adds a tax of 20 in every 100 to tea packed abroad.", "since": "2025-04", "source": ["order25"],
      "touches": [ { "map": "money", "node": "sales", "effect": "hurts", "how": "Its packs cost American shops more, so they order fewer." } ] },
    { "kind": "currency", "label": "A weaker rupee", "now": "The rupee has lost about four per cent against the dollar in a year.", "source": ["ar25"],
      "touches": [ { "map": "money", "node": "sales", "effect": "helps", "how": "Each dollar earned abroad turns into more rupees." },
                   { "map": "supply", "edge": "packmat>printers", "effect": "either", "how": "Paper from abroad costs more, but its rivals pay the same." } ] } ] }
```

Later, with each force's `id`:

```json
{ "sources": [ { "id": "order26", "title": "Order on import taxes, October 2026", "publisher": "United States government", "date": "2026-10-05", "url": "https://...", "type": "official" } ],
  "update": [ { "id": "f1", "now": "The tax was cut to 10 in every 100 in October.", "source": ["order26"] } ],
  "remove": [ { "id": "f2", "why": "The rupee has recovered, so it no longer moves the numbers." } ] }
```

| Field | Needed | What it is |
|---|---|---|
| `kind` | yes | `rates`, `currency`, `tariffs`, `rules`, `subsidies` or `other`. |
| `label`, `now` | yes | A short name (38 characters or fewer), and what is happening now, as a fact (300 characters or fewer). Never what will happen. |
| `since` | when known | The month it began. |
| `source` | yes | The document that says what is happening. If you could not confirm it, `"basis": "unverified"` in its place; it is then marked "not confirmed". New words in `now` need a source again. |
| `measure` | no | A series in the numbers table that gives its level, such as the central bank's rate. |
| `touches` | yes, 1 to 6 | Each place it lands: the `map`, and one box (`node`) or one link (`edge`, written `"from>to"`); its `effect`: `helps`, `hurts` or `either`; and `how`, in one plain sentence. In an `update` this is the whole new list. On the Debt map a repayment's box is `due-` and its month (`due-2026-03`); when two fall due in one month, each also carries its `what` (`due-2026-03-bank-loan`). `wb show debt` lists them. |

Up to seven forces and 18 pushes in all (one force on one place), whichever way a force is added. What is counted on the map is pushes, with the number of places said beside it. The map draws as many places as it has room for, each force's first place before anyone's second, and says when some are not drawn. One that is not confirmed is marked so wherever it shows, and so is a change that is not confirmed. What is said about a force is fresh for six months from the date of the document it rests on, so new words resting on an old document are as old as that document. Only when the document carries no date does it count from when the words or the document last changed. Changing only where it lands does not renew it. The investor's own views cannot be touched by one, nor a link that joins one, nor the room for error they asked for: point at the box of the business, and say what it means for the view with `wb view note`.

## What the tool refuses

It refuses numbers with no unit, period or source; a series in two units, or a named money figure in a different unit from the rest; a named series at the wrong rhythm; money that went out written as a negative; a day that does not exist; a period that has not ended (a year to December, until 31 December); a share price or share count of zero; a number of years that is not whole; a lender with no `book`, or with one dated away from its profit; a Debt map with no `cash` at the balance sheet date; a line on a series that isn't in the table; an assumption or a case with no reason; fewer than three cases, or cases out of order; how much room for error is enough, unless it is in the investor's words; a promise with no date or no document; a result in words for a promise about a number; a new date that was given before the promise was made, or that its series is never reported for; an outside force that touches nothing on the board, or the investor's own rule, or more than 18 pushes in all; words that say what to do or what a share is worth, or that pass a verdict on people, wherever the board would repeat them (a finding by a court or a regulator can be recorded as that); a name that every object answers to, such as `constructor`; and any attempt to write, edit or undo a map it draws itself (`cash`, `price`, `value`, `debt`, `promises`, `forces`).

It refuses a map, and says why, when: a label or text is too long; a box has no `detail`; a `kind` is unknown; a link points at a box that isn't there or repeats a pair; a figure has no source and isn't marked as an estimate; a money figure rests only on news; a source that is cited isn't defined, doesn't say what `type` it is, or reuses the id of another document; a figure changes but the summary or a walk-through step still quotes the old one; the walk-through has fewer than 4 or more than 7 steps, or a step's `focus` names a missing box; a base map lacks the boxes it needs (for example a Business map with no `customer`).

It warns, but still draws, when: there are more than 12 boxes; a box isn't linked to anything; a finance word (EBITDA, capex, moat and the like) is used without explaining it; `columns` is missing; the Money flow map has no weights; a source has no date, or its stated `type` doesn't match the site it is on.

After every change it also reports what its checks found across the whole board: the same figure with two different values on two maps, money into or out of total sales that doesn't add up to about 100, a thesis point with nothing for or against it, loans on the Debt map that disagree with the numbers table, sums on the price maps that start from a year more than nine months older than the price, a map of its own that can no longer be worked out from what is recorded, and readings already in the table that it would refuse today. A money figure saved with the wrong sign is left out of every sum until it is put right, and the map says so. Those are shown to the investor too (under **Checks**), so fix them or say why they are right.
