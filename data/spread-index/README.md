Open Broker Spread Index (`tradingrail-spread/0.1`)
===================================================

This directory stores community-submitted, anonymized broker spread receipts generated locally by TradingRail from paired Bid/Ask tick exports (such as MetaTrader 5 Market Watch -> Symbols -> Ticks).

What a receipt contains
-----------------------

- Broker label, account tier (`standard`, `raw`, `ecn`, `pro`, `cent`, `other`), and symbol.
- UTC date range (`fromDate` to `toDate`) and total tick count.
- Nearest-rank median, P95, and peak spreads in both price units and basis points (`bps = spread / medianMid * 10000`).
- Per-UTC-hour tick counts, median, and P95 spreads.
- Canonical SHA-256 digest (`sha256`) over all fields.

What is never committed here
----------------------------

- Raw tick files or individual tick timestamps.
- Broker login IDs, account numbers, statements, or server addresses.
- Unverified claims or paid placements. Rankings sort strictly by ascending tick-weighted `medianBps`, then `p95Bps`.

How to contribute a receipt
---------------------------

1. Export paired Bid/Ask ticks locally from MT5 (Market Watch -> Symbols -> Ticks -> Export).
2. Generate a signed, anonymized receipt locally in the browser (`Broker spread check -> Export anonymized spread receipt`) or via CLI:

   ```sh
   npx -y github:naimkatiman/tradingrail spreads --ticks ticks.csv --broker "Broker Name" --account raw --symbol XAUUSD --offset 120 --receipt > data/spread-index/broker-raw-xauusd-2026-12.json
   ```

3. Verify locally before opening a PR:

   ```sh
   npx -y github:naimkatiman/tradingrail index verify data/spread-index/broker-raw-xauusd-2026-12.json
   ```

4. Merge all receipts into a deterministic ranking snapshot:

   ```sh
   npx -y github:naimkatiman/tradingrail index merge data/spread-index/*.json
   ```

5. Rebuild the leaderboard in [INDEX.md](INDEX.md) and commit it with your receipt:

   ```sh
   npm run spread-index
   ```

GitHub Actions runs `tradingrail index verify` on every receipt JSON in this directory and checks that INDEX.md matches the receipts.
