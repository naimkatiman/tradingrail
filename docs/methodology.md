Methodology
===========

TradingRail measures historical changes. The original 0.1 report format is preserved. It does not place orders, offer signals or assess a person's suitability to trade. Quotes support a reconstruction of prices. A statement describes what the broker reported. Neither a reconstruction nor a matching checksum guarantees an actual fill.

Public daily rates
------------------

The source is the European Central Bank, which provides free euro reference rates at https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html. TradingRail calculates same-date cross rates as the quote currency per euro divided by the base currency per euro. EUR is one. Long exposure change equals the ending rate less the starting rate, times base units. Short reverses the direction. Percentage change divides the signed rate difference by the starting rate. Display rounding follows calculation.

The time selector counts ECB publications. Holidays, weekends and missing publications can lengthen an interval. Each bar ends on the selected date. The loss count uses overlapping windows, including matches exactly at the threshold. No intraday path, spread, margin, funding or actual fill is inferred. The server uses a one-hour feed cache. Failed validation, source outage or an older series uses the embedded snapshot. Check its date before use.

Hosted connections
------------------

Opening the public Live quotes page connects directly to BiQuote. No account is required. Pause stops the connection and clears quotes. Shared links select one public symbol without including a price or account history. The browser sends public instrument names over one WebSocket. If the connection drops, a labeled HTTPS snapshot from the same provider can appear during retry. Bid and ask must be positive, ordered and recent. Quotes older than ten seconds and future timestamps over two seconds ahead are suppressed. A connected socket does not mean every symbol is fresh. The median uses the lower central spread for an even sample. This display is separate from the broker and file workspaces.

Private sync in Checkup uses an isolated frame without access to the workspace document or storage. It makes only GET requests to the official StocksTrader account list and deals history, at least half a second apart per connection. The broker receives the access token in an authorization header. The connector requests no quotes, order changes or trading access. Its local timeout does not revoke a token at the broker.

The account list must confirm an enabled demo. History uses a fixed UTC window and 500-record pages. The import rejects invalid or repeated deals, failed pages and histories over 50,000 records. Offset pagination cannot establish that the broker’s history stayed unchanged during all requests. The import uses only settled trade records in account currency. A recently closed deal awaits end-of-day conversion and appears only in the pending count. Open and closing deals are excluded.

Checkup uses the original quantity in broker units and the broker’s reported settled profit once. No separate charges, broker stops, equity or execution prices are inferred. Netting and partial closes can produce several deals. The review therefore measures the selected deal history and does not reconstruct whole positions. No token or account ID is included in the journal. Exports can contain private trading information.

Local spread review
-------------------

Each paired quote contributes one ask minus bid. Hours group all records by UTC hour across dates. Percentiles use the nearest rank, with the lower central value for an even-sized median. The cost estimate scales one full spread by base units in quote currency for a linear contract. It excludes commission, price movement, financing, account currency conversion and slippage. One tick can have a different weight in elapsed time than another. This review cannot establish a realized cost.

Evidence and privacy
--------------------

The browser keeps files in memory. Reloading clears personal inputs. FX exposure uses the dated reference series. The other views show labelled examples until you import records. Importing a new dataset replaces all previous inputs. The main workspace and downloaded HTML make no browser price requests. The hosted page receives public ECB rates in its initial HTML. An optional, separate quotes page makes its own requests to BiQuote. The separate records command contacts public APIs when invoked with --live. No credentials are needed.

A JSON report includes aggregate results, a fingerprint of normalized inputs and a digest of the report body. Open the same view with the same data and settings to compare. The digest covers JSON property order. A reformatted document with changed key order will fail. Keep the original. A person can fabricate an input or recompute a checksum. This is a reproducibility check, not an attestation. Trade totals, filenames in screenshots and detailed CSVs may be sensitive.

Formats
-------

Use UTF-8 or BOM-marked UTF-16 with a header row. A comma, semicolon or tab separates fields. Use decimal points without thousands separators. Each input is limited to 24 MiB. The browser can generate complete artificial examples from Import data. Timestamps accept ISO 8601, Unix seconds or milliseconds, YYYY.MM.DD HH:mm:ss, or day-first DD.MM.YYYY HH:mm:ss with an optional GMT+hhmm suffix, each with optional milliseconds. All calculations and displays use UTC. For dates without zones, use the broker's offset in minutes east of UTC. Split exports when the offset changes.

Prices, either one of these headers

    time,symbol,open,high,low,close
    time,symbol,bid,ask

Supply at least two distinct times in increasing order and at most 200,000 observations. One instrument per file. A historical export with a `Gmt time` or `Local time` column and no symbol column also works: `Gmt time` is read as UTC, and the symbol comes from the import panel. Such exports are usually bid-only or ask-only bars, so the midpoint caution below applies. MT5 DATE and TIME can be separate columns with angle brackets. Specify the symbol in the import panel if the file omits it. Both bid and ask must be present for every tick. Do not silently fill missing quotes or drop duplicate times. Use exact market names. XAUUSD and XAUUSD.m are distinct. A slash in a currency pair is normalized away.

A bar's timestamp is its opening time. The default interval is the most frequent positive difference, choosing the shorter interval on a tie. Specify the actual duration if a file is sparse. Bars are interpreted as midpoint OHLC. MT5 often supplies bid-only or last-trade bars. Use paired ticks where possible. A midpoint bar cannot be reconstructed exactly from a bid-only bar without information about the ask.

Signals

    id,time,symbol,side,kind,entry,stop,target,expires,edited

Use BUY or SELL, with market, stop or limit. The stop and target have to surround the planned entry in the correct direction. ID may be omitted for generated row numbers. An empty kind means market. Empty expiry uses the holding limit. An explicit expiry must be later than publication. An edited flag of true or 1 keeps the row in the ledger and excludes it from scoring. File limit is 5,000 signals.

For a single Telegram Desktop JSON chat export, the parser recognizes templates such as

    BUY XAUUSD @ 2500 SL 2490 TP 2520
    SELL LIMIT BTCUSDT 69500 SL 70000 TP 68500

It uses the message's Unix timestamp. It ignores service messages, replies, zones, multiple targets, pictures and unsupported text. It reports the total skipped. Edited signals are visible but unscored, and the luck test counts them as losses. An export cannot prove the original content of edited or deleted messages, completeness or actual receipt time. The maximum is 50,000 messages. No login or bot token belongs in an export.

Positions

    id,open_time,close_time,symbol,side,lots,net,sl

Use closed positions in one account currency. The net column already includes costs. Alternatively supply profit plus signed commission, swap and fee columns. Charges are usually negative. Omitted charges contribute zero to the net calculation. Checkup marks them unavailable. An explicitly reported zero counts as an observation. Never use both representations together. For English MT5 HTML, use the Positions table with both Time columns, Position, Symbol, Type, Volume and Profit. The importer reads table text only. Raw order and deal tables, localized reports and Excel workbooks require conversion. Use at most 50,000 rows.

For an itemized file use the following header.

    id,open_time,close_time,symbol,side,lots,profit,commission,fee,swap,sl

TraderDNA Checkup
-----------------

Entry time groups trades by their opening timestamp in four-hour UTC windows. The left boundary is inclusive. Selecting the lowest observed window uses hindsight. Its net includes winners as well as losers and cannot establish that trading at another time would have improved the result.

Size cap uses the median lots of up to 20 same-symbol positions closed strictly before the new entry. Five prior closes are required. The modeled lots are the smaller of actual lots and the selected multiple of that median. Each affected position contributes its reported net multiplied by the modeled-to-actual lot ratio minus its original net. The calculation keeps the original entries, exits and historical medians. It assumes costs and profit scale linearly and ignores broker lot increments, minimum commissions, margin constraints and changes to later decisions. A smaller loss contributes positively. A smaller gain contributes negatively. Only resized positions appear in the selection.

Charges sums each reported field separately with its original sign. Positive credits offset debits. Swap represents financing. The file does not establish actual spread, slippage or the cause of a loss. Entry, sizing and charge groups can overlap. Never add their results as potential savings.

The selected Trade CSV includes the contributing trades and can contain private data. The entry-time selection key runs from 0 through 5 for the four-hour windows starting at 00, 04, 08, 12, 16 and 20 UTC. The size selection key is a median multiple. The original 0.1 JSON report verifies the net ledger and its aggregate metrics, excluding the diagnostic charge breakdown and size scenarios. Reclassifying charges without changing net leaves that fingerprint unchanged.

Account snapshots

    time,balance,equity,flow

The first balance and equity must be positive. Start with zero flow, then use positive deposits or negative withdrawals. Each external cash flow is treated as occurring at the end of the interval. Omission means zero. Use the same currency throughout, at most 50,000 observations. Do not build an equity curve from closed profit alone.

SignalProof
-----------

1. Read each signal at its publication time. Add the modeled entry delay. A market order uses the first opening observation at or after that cutoff. No past high, low or close becomes an earlier fill. A 30-second delay can move an entry to the next 15-minute candle. Supply ticks to investigate seconds.
2. A stop entry must reach or pass its level in the trade direction. A limit entry needs a price at least as favorable as the specified level. The opening price takes precedence over the range inside a candle. A candle spanning eligibility that touches an entry or cancellation level for a pending order is unresolved. A signal that opens beyond its planned range can be missed.
3. Buy at ask and exit at bid. Reverse sides for a short. On midpoint candles, a fixed spread per candle is the opening midpoint multiplied by the configured spread in basis points, divided by 10,000. Each side uses half of it. On ticks the observed spread replaces the modeled spread. Trigger and exit checks use these quotes.
4. A protective stop crossed by an opening gap takes the worse opening quote. Target improvement is capped at the target. If the candle could have reached both exits in either order, retain an ambiguous row. A limit or stop order also remains ambiguous if the result depends on whether the exit preceded entry. Entry bucket is the candle start or quote time, not an exact broker timestamp.
5. A missing candle or tick gap beyond the selected tolerance prevents a score across that gap, including weekends. A partial candle at expiry is not used to infer an intrabar result. At a fully covered time exit the last eligible closing quote is used. Unfinished signals remain unscored. The holding window starts at publication. A file that would require more than eight million path observations per evaluation is rejected. Shorten the file or reduce overlapping signals.
6. Planned risk is the absolute planned entry minus stop distance. Gross R is the direction-adjusted movement between entry and exit midpoints divided by planned risk. Net R deducts entrance and exit half-spreads plus two sides of slippage and one round-trip fee, all divided by planned risk. One basis point is 0.01 percent. Fees and slippage use the entry midpoint. Swap, tax, financing, margin, queue position and market impact are excluded.

Cumulative results are summed by resolution order, starting at zero. Win rate counts strictly positive net results divided by scored results. Flat outcomes stay in the denominator. Drawdown is the largest peak-to-later-trough fall in cumulative net R. No scored result means no rate. Overlapping ideas share no capital constraint. This curve is not an account balance.

Comparing execution assumptions
-------------------------------

The 2× test in SignalProof preserves the original settings and replays the full signal set. It doubles only the modeled spread on midpoint candles and the modeled slippage per side. Recorded bid and ask prices never change. Fees, delay, expiry and the holding limit stay fixed. When doubling exceeds a control's allowed range, the test is unavailable. This scenario is hypothetical. It does not establish a worst case.

Each run recomputes the entry and exit quotes. A change in spread can move a stop to a different observation, cause a missed entry or change the midpoint corresponding to a target. The comparison pairs the same signal ID across both runs. Its exit-price and time counts compare signals scored in both runs. A coverage change is shown separately. Gross change plus cost effect equals net change before rounding. Cost effect is the original total cost less the tested cost.

The chart uses one step per scored exit, ordered by resolution time. The horizontal distance between adjacent exits does not represent elapsed time. Before-cost and after-cost values use the same scale. The amber bracket measures their difference. On a chart point, the labeled signal's result is for that trade alone. The curves are cumulative.

Restore original returns to the state before the test. Manually changing a tested input turns the scenario into a regular editable comparison. Switching tools ends a temporary test. Export captures the active assumptions.

Strategy Lab
------------

Use supplied signals or generate independent candidates from closed candles. Breakout enters with a close outside the earlier high-low range. Fade takes the opposite side. Mean crossover requires the close-minus-prior-mean sign to change between successive observations. Gaps restart the lookback. The levels use the completed signal candle's close, the selected stop in basis points and target multiple. A candidate can overlap another.

By default, the last 30 percent of eligible ideas by publication order form a later comparison period. Ties at the boundary stay together. Edited and other-market inputs do not move that boundary. Earlier ideas without a known result before the cutoff are purged. Each side needs 30 scored results before a directional comparison is shown. A positive training mean and non-positive later mean produce a sign reversal label. A later positive mean below half the earlier mean is labeled weaker. These are descriptive thresholds. Repeated selection or changing parameters after viewing a holdout contaminates it. A fresh, frozen forward test is still necessary.

Luck test (`lib/edge.js`). Start with one unit and bet a fixed share of the free cash on every signal when it is published. If the expected after-cost result is zero or worse given everything known at that moment, the expected pile never grows, so by Ville's inequality the chance that it ever reaches 1/0.05 = 20 units is at most 5 percent. The reported evidence is the average pile over 20 bet sizes spread evenly up to half the free cash per full loss, which avoids choosing the best size afterwards. With `trials` versions tried, the pile must reach 20 times that number. The limit holds at any sample size, for any win rate, and when the check is repeated after every signal. A stake stays locked until its signal closes, so overlapping signals share the same cash, and signals published at the same moment split one stake evenly. A full loss is what the trade would lose at its stop, after costs, from the price it was really filled at. That can be several times the planned R when the price had already run from the quoted entry. A trade that was entered but has no known result (still open, a price gap, an ambiguous candle) counts as a full loss. So does a signal that was edited after it was published, whatever market it names now, because the edit may have followed the result. Its stake comes back at whichever later moment is worst for the total, so no choice of edits can raise the evidence. Posts that were deleted, or rewritten so they no longer read as signals, leave no trace and are not covered. A signal that was never entered gives its stake back. These rules matter: merging overlapping signals into an average looks harmless, but losers often stay open longer than winners, so the average hides them. It assumes a loss is normally no worse than twice that full loss. If the record holds a worse one, every bet is made small enough to have survived it. The result sits beside the report digest rather than inside it, so earlier 0.1 reports still verify. It says nothing about whether the supplied signals are complete, were published on time, or will keep working.

Conditions use the 20 price changes available before publication. Divide absolute endpoint change by the sum of absolute moves. A ratio below 0.4, or a flat sequence, is range. Otherwise label by direction. The sensitivity table reruns fills with zero added costs, doubled assumptions subject to input limits and one extra candle of delay or 30 seconds on ticks. Actual bid/ask differences remain in tick tests.

The seeded stress simulation requires 10 scored results. It generates 1,000 paths of up to 250 trades, drawing circular five-trade blocks from the ordered net R results with replacement. Each step multiplies the remaining capital by one plus net R times a risk fraction, floored at zero. The default is 1 percent. Counts are fractions of simulated paths. This approach does not model simultaneous exposure, changing strategies or unknown tail events. A zero failure count is not proof of safety.

TraderDNA and CopyRisk
----------------------

TraderDNA groups entry times into eight-hour UTC windows. It uses the median lots of up to 20 earlier positions in the same symbol closed strictly before entry. At least five are required. A size flag requires twice that median. A quick re-entry flag requires at least 1.5 times the median within 15 minutes of a loss. A blank or zero supplied stop is flagged. A missing stop column is unknown. Flags can overlap. They do not prove motivation.

CopyRisk links the ratio (current value minus end-of-interval external cash flow) divided by prior value for equity and balance separately. Each index starts at one. Depletion terminates that index. Drawdown compares the index with its highest previous level. Reported drawdown is limited to observed snapshots. Floating loss is the positive part of balance minus equity. Its ratio uses positive balance only. Include intraday snapshots to observe intraday losses. The app cannot detect unobserved losses or identify a safe provider.

MarketReplay
------------

The chart shows up to 55 of the revealed observations. An order uses the last revealed midpoint for planned risk and advances one step to attempt an entry. There is no additional entry delay in this mode. One position at a time is allowed. A manual close attempts the next open subject to earlier protective exits. Costs and the holding limit are frozen at entry. Unfinished attempts at the file boundary or the 10,000-observation practice limit receive no score. Each completed attempt records its last known observation. The review never includes later candles, and an exit at the opening price reveals only that opening observation for the exit candle. Restart discards practice history. Practice is local and unsynchronized.

Checking public records
-----------------------

The browser's Public records panel accepts saved JSON totaling up to 24 MiB. A Clasig check requires root.json and every matching archive page. Supply a single TradeClaw cost-field export with provenance for a cost check. Use the CLI for paging or larger datasets.

    node records.js clasig --live
    node records.js clasig --live --timing
    node records.js tradeclaw --live --pair XAUUSD --month 2026-11

The Clasig verifier recomputes the event chain and complete root using canonical JSON and SHA-256. It rejects missing records and mixed snapshots. A matching supplied root cannot establish independently witnessed publication time. Keep a previously trusted root if independent comparison matters. Only the timing option requests OKX BTC/USDT history. It compares confirmed minute candles to each current hourly candle and uses seconds only when the first relevant touch falls inside the publication minute. It leaves mismatches unresolved and stops after 100 candidates or three consecutive network failures. A level reached before publication may be touched again later. No original score is changed.

The TradeClaw check aligns rows to provenance by identifier and UTC timestamp, verifies rounded and unrounded gross R and modeled costs, then recomputes the mean result. The public rolling window may truncate older periods. This checks arithmetic, not the accuracy or completeness of the supplied outcomes.

Sources

- [Clasig public format](https://clasig.io/llms.txt) and [receipt algorithm](https://clasig.io/agent/v1/method.json)
- [TradeClaw public data definitions](https://tradeclaw.win/open-data)
- [MetaTrader quote history and tick exports](https://www.metatrader5.com/en/terminal/help/trading/market_watch)
- [MetaTrader testing methodology](https://www.metatrader5.com/en/terminal/help/algotrading/tick_generation)
- [OKX historical candles](https://www.okx.com/docs-v5/en/)
- [JSON canonicalization](https://www.rfc-editor.org/rfc/rfc8785.html)
- [Investor.gov guidance on performance claims](https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-47)

Report privacy
--------------

The PNG is a local picture of the selected summary. Counts only omits monetary amounts and returns. Even counts can disclose performance, so review the image before sharing. The picture does not include symbols, dates, order identifiers, source files or individual trade rows.

The JSON is a separate reproducibility record. It always includes aggregate results and fingerprints, even when the preview says Counts only. It can also contain the market, configuration, group statistics and time bounds for the active tool. Choose the same files, view and controls when checking it. A matching fingerprint is evidence of agreement with the local calculation.

Detailed CSV includes times and individual outcomes. Print and PDF use the visible workspace. Changing the image setting does not redact those formats.
