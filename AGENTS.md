Using TradingRail
=================

- **Job:** check whether a backtest or signal feed holds up after costs, luck, random entries and look-ahead. Read-only, offline, places no orders.
- **Command:** `npx -y github:naimkatiman/tradingrail audit --trades <export> --prices <candles> --trials <versions tried> --beat-random --format text` (`--signals` for entry, stop and target signals; `peek --run "<cmd>" --prices <file>` for look-ahead).
- **Exit codes:** 0 passed, 3 checked and failed a bar you set, 1 bad input or a gate that cannot apply, always with a sentence saying why. MCP: `npx -y github:naimkatiman/tradingrail mcp` (tools check_backtest, check_signals, check_sharpe, check_lookahead, measure_broker_spreads).

TradingRail contributor instructions
===================================

Read README.md and docs/methodology.md before changing calculations.
Keep the main workspace and download offline after loading. Only the opt-in quote page and isolated demo frame may connect to their respective providers. Use synthetic examples for simulated trades. Attribute official public ECB observations separately from simulations. Never commit statements, private messages, credentials, vendor prices or screenshots containing personal data.

Run npm test before a change and after each implementation step. Add a regression test whenever a calculation changes. Check a phone layout and a desktop layout when changing the interface. Do not add dependencies without approval.

Past mistakes
-------------

2026-12-18. The journal retained only net, losing reported charges. Keep explicit zero distinct from missing fields and preserve the original order of fields for legacy net fingerprints. A modeled cap includes reduced winners and losers. Test same-instant closes, partial fees, credits and the exact trade ID opened from a sorted result.

2026-12-18. MT5 tick exports can end in empty optional fields. Keep the last tab, validate the quote pair and preserve the broker clock offset. Verify dates with millisecond fixtures and reject partial quotes.

2026-12-18. A stationary pointer could leave the previous tooltip visible when the keyboard changed the selected exit. Check Home, hover, ArrowRight and Enter together. Preserve the signal ID across compatible cost and chart changes and clear it on a new dataset.

2026-12-17. A results table with no buttons was inaccessible to keyboard users on narrow screens. Give each scroll region a visible focus state. Check portfolio tables at phone widths.

2026-12-17. Replacing navigation reloaded a static logo. Chrome also requested the icon on route changes. Keep the image mounted and embed the favicon. Observe the network from file selection through all views and clearing data.

2026-12-18. Check every relevant level in a candle spanning eligibility. Exclude unrelated markets and edits from the holdout boundary. A depleted account cannot resume a linked return through a deposit. Confirm all cases with test/evidence.test.js.

2026-12-18. Enter on a plotted signal could activate the newly focused close button. Cancel default activation before opening the dialog. Check arrow, Enter, Escape and pointer selection in the same browser session.

2026-12-18. A slow startup could request the navigation mark after the browser signaled network idle. Put the image in the original document and embed it in offline builds. Check requests while dragging, restoring and printing.

2026-12-18. A signal inspector must label a closing price with its actual close time, not the start of the candle. Keep only the opening observation at an opening fill and replay the boundary cases in test/timeline.test.js.

2026-12-18. A global 3D preference sent journal, account and practice prices to a mesh requiring gross and net R. Enforce the chart format and finite two-edge data before extrusion. Test every top-level view with real WebGL and forced fallback.

2026-12-18. Rebuilding the practice screen after each step dropped keyboard focus. Opening mobile navigation also left playback running behind it. Press Enter twice on Step, pause behind the menu and compare the chart and header when only unrevealed data changes.

2026-12-18. A live cost change cleared the headline but left an old scored exit visible until pointer release. Replace the inspector even when no results exist. Drag across a one-to-zero-to-one scoring transition without dispatching change.

2026-12-18. Crossing the doubled-cost limit moved the dial by 51 pixels during a drag. Keep the unavailable state in the existing control, show comparisons after the inputs, and track a gesture from its initial bounds. Verify a 16.7 to 3.3 to 10 bps gesture at 320, 390 and 1440 pixels.

2026-12-18. A file edit during a slow price read could mix selections. Read files from the same submit snapshot and keep the form open if any input changes. In Lite, capture the visible ID before closing the tooltip. Test a delayed price read with a changed signal file and Enter on a hovered point when the slider is elsewhere.

2026-12-18. A 320px detail dialog could appear under a stationary pointer, selecting the first candle upon opening. Require movement or a click to inspect a different price. Confirm the opening observation is the last, then test Home and End.
