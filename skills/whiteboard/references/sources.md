# Where the facts come from

The board is only as good as its sources. Three rules, in order:

1. **The company's own numbers first.** Sales, costs, profit and cash come from a filing, the company's own report or results, a stock-exchange filing, or a recognised data site that copies those. Never from a news story alone: the tool refuses that.
2. **The newest that exists.** The latest full year for the six maps, then the latest quarter for what to watch. Give every source its date. Run `wb check` to see what is getting old.
3. **Open it before you cite it.** A search summary is not a source. If you could not open the page, the figure is an estimate and its `detail` says so.

`wb where "<company>" --ticker X --exchange Y` prints the pages to open for one company.

## Indian companies (NSE, BSE)

**Start with Screener.** One page holds ten years of yearly figures, about three years of quarters, the balance sheet, cash flows, shareholding, and links to every annual report, results filing and results call.

- `https://www.screener.in/company/<NSE symbol or BSE code>/consolidated/` Cite it as `"type": "data"`, publisher "Screener", with the date you opened it or the period of the newest column you used.
- "Consolidated" is the whole group, and is what the board uses throughout. If that page is empty, the company has no subsidiaries: drop `/consolidated/`. Never mix the two without saying so in the box's `detail`.
- Cash-flow tables print money going out with a minus sign. In the numbers table it goes in as a plain amount. "Total income" is sales plus other income: the `sales` series wants sales alone.
- Figures are in Rs crore. Say which year (`Mar 2026`) or quarter (`Sep 2026`) each one is for. "TTM" is the last twelve months, not a financial year: put it in the numbers table under the month it ends in (`2026-09`), and the tool treats it as what it is.
- Indian accounts show interest paid under cash from financing, not under cash from running the business. Open that row in Screener's cash-flow table and put it in as `interest-paid`, along with `dividends`, `debt-repaid` and `debt-raised`, so the Profit to cash map can say where the money went.
- Screener gives the totals (sales, expenses, profit, borrowings, cash flow). It does **not** give the split by product or region, the names of suppliers or customers, or the reasons. For those open the **annual report** and the **investor presentation** linked under Documents on the same page (`"type": "company"`), or the filing on the exchange (`"type": "exchange"`): `https://www.bseindia.com`, `https://www.nseindia.com/get-quotes/equity?symbol=<symbol>`.
- Results-call transcripts (also linked there) are the company speaking: good for plans and reasons, `"type": "company"`. A promise made on a call is a claim, not a result: record it as a promise, below.

## US companies (NYSE, NASDAQ)

There is no single summary site to lean on, so use the filings themselves.

- **SEC filings** (`"type": "filing"`): `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=<ticker>&type=10-K&dateb=&owner=include&count=10`. The 10-K is the yearly report (sales by segment, suppliers, competitors, risks, big customers). The 10-Q is the quarterly one. An 8-K carries each results announcement.
- **The results press release and presentation** on the company's own investor-relations site (`"type": "company"`): the quickest place for the income statement, sales by segment and the forecast for the next quarter.
- If sec.gov will not open from here, use the company's own copy of the same filing, or a full copy of it elsewhere, and cite it as the filing it is. The tool will remind you that the site usually carries news; that is expected for a mirror. Prefer the regulator's or the company's own copy whenever it opens.
- Fiscal years differ (a company's "fiscal 2026" may end in January 2026). Always give the date the period ended.

## Everywhere else

The filings on the exchange where it is listed or with that country's regulator (`exchange`, `filing`), then the company's own annual report, results and presentations (`company`).

## What management promised

Look where they had to be specific, and note the day.

- **Results-call transcripts** are the best place: the opening remarks and the answers to "when" and "how much". Read the ones just after the yearly results for the last two to four years first. For Indian companies they are linked on the Screener page; for US ones, on the company's investor-relations site.
- **Annual reports**: the letter to shareholders and the section on what comes next. Set last year's report beside this year's: what was going to happen, and is it mentioned again?
- **Investor presentations and results releases**: targets with a year beside them ("Vision 2027", "by the end of the year").
- **What came of it** is in the documents after the date: the accounts for a number, a later call or an exchange filing for a plant, a launch or a purchase.

Quote their words, not a newspaper's version of them. "We aim to", "we hope to" and "over time" are not promises. A date is.

## What is outside the company

Say what is happening from whoever decides it (`"type": "official"`), then use the company's own words for what it does to them.

| What | Where |
|---|---|
| Interest rates | The central bank's own statement: Reserve Bank of India (`rbi.org.in`), Federal Reserve (`federalreserve.gov`), European Central Bank (`ecb.europa.eu`) |
| Currency | The central bank's published rate, or the exchange-rate line in the company's own report |
| Import and export taxes | The government order or customs notice itself. For India: `cbic.gov.in`, `dgft.gov.in`. For the US: `ustr.gov`, `federalregister.gov` |
| Regulation | The regulator's order or circular: for India, SEBI, the RBI, IRDAI, TRAI, CDSCO and so on |
| Subsidies | The ministry's scheme notice, and the company's accounts for how much it actually received |
| How it lands | The risks section of the annual report, and what management said about it on the last call |

News is fine for noticing that something changed. Open the notice before you say what it is.

## What news is for

News (`"type": "news"`) is the right source for what happened and why, for rivals, for regulation, and for risks the company would rather not dwell on. Use the well-known papers and wires. It cannot be the only support for a money figure, and a claim found only in the press about who supplies or buys from whom goes on the board as `"basis": "unverified"` until a document confirms it.

## When sources disagree

- A filing beats a press release, which beats a data site, which beats news.
- A newer document beats an older one for the same period only if it says it is restating the figure. Otherwise they are two different periods: say which each is.
- If two good sources still disagree, show the filing's figure, and say in the box's `detail` what the other source says. Do not average them.
