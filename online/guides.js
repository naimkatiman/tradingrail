// Static how-to guides for the hosted site. Plain HTML with one hashed style
// block: no script, no external request, nothing read from the visitor.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const site = 'https://tradingrail.com'
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

export const guides = [
  {
    slug: 'check-tradingview-strategy',
    title: 'Check a TradingView strategy backtest before you trade it',
    description: 'Drop the Strategy Tester List of trades into TradingRail to see the Sharpe on its later, unseen trades, how deep the drawdown could go, and whether its timing beat random trades in the same market.',
    lead: 'A Strategy Tester report shows the backtest at its best. Drop its List of trades into TradingRail Checkup and three checks run on it: the Sharpe of the later 30% of trades, which a strategy tuned on the whole test often cannot keep, how deep the drawdown could go if the next trades look like these, and whether the timing beat the same trades slid to random moments in that market.',
    sections: [
      ['Export the trades from TradingView', `<ol>
        <li>Open the chart with your strategy and the <b>Strategy Tester</b> panel below it.</li>
        <li>Choose the <b>List of trades</b> tab and download it as CSV. Keep TradingView's file name: it names the exchange and the market, and Checkup reads the market from it.</li>
        <li>For the random-trades check, also export the chart's candles: open the chart's layout menu and choose <b>Export chart data</b>, which TradingView offers on its paid plans. Use the same timeframe the strategy runs on. Without candles, the other two checks still run.</li>
      </ol>
      <p>A freqtrade backtest result (.json), a backtesting.py or vectorbt trade list, an MT5 report and a plain trades CSV work the same way.</p>`],
      ['Run the three checks', `<ol>
        <li>Open <a href="${site}/#journal">Checkup</a>, choose <b>Import trades</b> and <b>Review trades</b>.</li>
        <li>Choose the List of trades as <b>Closed positions</b> and, if you exported it, the chart data as <b>Price history</b>.</li>
        <li>Under <b>Clock and price settings</b>, set the offset to your chart's time zone in minutes east of UTC, for example 480 for UTC+8. TradingView writes times in the chart's zone.</li>
      </ol>`],
      ['Read the result', `<ul>
        <li><b>Unseen Sharpe:</b> the Sharpe ratio of the later 30% of trades, each booked on the day it closed. A strategy tuned on the whole history often looks much worse here. It needs at least 60 days of later trades.</li>
        <li><b>If trades repeat:</b> your own trades drawn again 1,000 times in blocks of five. It shows a typical drawdown, one that only 5% of runs went past, and how often the total ended at or below zero.</li>
        <li><b>Random trades:</b> the whole set slid to 1,000 random moments in the same market, keeping each trade's side and length. If random timing did as well, a rising market paid for the result, not the entries.</li>
      </ul>
      <p>Results stay in the account currency, after the commission set in the strategy's properties. An open trade at the end of the test is left out and counted. The same checks run on the command line with <code>npx -y github:naimkatiman/tradingrail audit --trades &lt;file&gt;</code>, and in CI.</p>`]
    ],
    cta: [`${site}/#journal`, 'Open Checkup']
  },
  {
    slug: 'mt5-trade-journal',
    title: 'A free MT5 and MT4 trade journal that runs in your browser',
    description: 'Drop your MetaTrader 5 positions report or MetaTrader 4 statement into TradingRail Checkup to see which entry hours, oversized trades and charges cost you money. No sign-up, nothing uploaded.',
    lead: 'Export one report from MetaTrader 5 and drop it into Checkup. In a few seconds you see which entry hours lose money, whether larger trades after a loss hurt you, and what commission and swap took from your result.',
    sections: [
      ['Export the report from MT5', `<ol>
        <li>Open the MetaTrader 5 desktop terminal and press <b>Ctrl+T</b> to show the Toolbox.</li>
        <li>Open the <b>History</b> tab, right-click inside it and choose <b>Positions</b>.</li>
        <li>Pick the period you want, then right-click again and choose <b>Report</b>, then <b>HTML</b>. Save the file.</li>
      </ol>
      <p>On <b>MetaTrader 4</b>, open the <b>Account History</b> tab in the Terminal (Ctrl+T), right-click, choose the period, then right-click again and choose <b>Save as Detailed Report</b>.</p>
      <p>For a <b>TradingView</b> strategy, open the <b>Strategy Tester</b>, go to <b>List of trades</b> and download it as CSV. Keep TradingView's file name, which names the market, or enter the symbol under Clock and price settings. Set the clock offset to the chart's time zone.</p>
      <p>Use a report in English and in one account currency. A trades CSV also works. The import form has a CSV example with the column names.</p>`],
      ['Open it in Checkup', `<ol>
        <li>Open <a href="${site}/#journal">Checkup</a> and choose <b>Import trades</b>.</li>
        <li>Drop the HTML report on the form. Under clock settings, enter your broker's server offset in minutes east of UTC, for example 120 or 180.</li>
        <li>Tick <b>Remember these files in this browser</b> if you want the journal to reopen next time. Leave it off on a shared computer.</li>
      </ol>`],
      ['What you will see', `<ul>
        <li><b>Time:</b> your net result by four-hour entry window, so a losing session stands out.</li>
        <li><b>Oversize:</b> what your result would have been with a cap on trade size, compared with your usual size in that market.</li>
        <li><b>Charges:</b> commission, fees and swap as reported by the broker. A report that only gives net profit cannot show this split.</li>
        <li><b>Trades:</b> every position behind a bar, ordered by how much it moved the result.</li>
      </ul>
      <p>Small samples are labelled. These are records of what happened, not predictions.</p>`]
    ],
    cta: [`${site}/#journal`, 'Open Checkup']
  },
  {
    slug: 'check-telegram-signals',
    title: 'Check whether a Telegram signal channel made money after spread',
    description: 'Replay every BUY and SELL call from a Telegram channel export against real MT5 prices, after spread and slippage, and see which calls could actually be entered.',
    lead: 'Signal channels post their wins. TradingRail SignalProof replays every call in a channel export against prices you supply, after spread and slippage, and shows which calls could only have been entered after the price had already moved.',
    sections: [
      ['Export the channel from Telegram', `<ol>
        <li>In Telegram Desktop, open the channel or group.</li>
        <li>Open the menu at the top right and choose <b>Export chat history</b>.</li>
        <li>Untick photos and other media, set the format to <b>Machine-readable JSON</b>, and export.</li>
      </ol>
      <p>Calls written like <code>BUY XAUUSD @ 2500 SL 2490 TP 2520</code> are read as they are. Most channels write calls their own way, with emoji, TP1 and TP2, or an entry zone. For those, open <b>Telegram format</b> in the import form and choose <b>Make a signal CSV to check</b>. It takes each call's first target, skips entry zones and replies, and says how many it skipped and why. Check the CSV by eye, fix or delete any wrong row, then choose it as the signal file.</p>`],
      ['Export prices for the same market from MT5', `<ol>
        <li>In MetaTrader 5, open <b>View</b>, then <b>Symbols</b> (Ctrl+U), and choose the <b>Bars</b> tab.</li>
        <li>Pick the symbol, the <b>M1</b> timeframe and dates that cover the channel's calls, then <b>Request</b> and <b>Export Bars</b>.</li>
      </ol>`],
      ['Replay it', `<ol>
        <li>Open <a href="${site}/#signals">SignalProof</a>, choose <b>Test my signals</b> and drop both files.</li>
        <li>Enter the broker's server offset for the price file so publication times and prices line up.</li>
        <li>Compare the result before and after costs, then try <b>2× spread and slippage</b> to see how fragile it is.</li>
      </ol>
      <p>An export cannot prove that a post was never edited or deleted, or when you received it. Edited calls stay unscored.</p>`]
    ],
    cta: [`${site}/#signals`, 'Open SignalProof']
  },
  {
    slug: 'mt5-spread-by-hour',
    title: 'See what your MT5 broker really charges in spread, hour by hour',
    description: 'Export tick data from MetaTrader 5 and measure your broker\'s median and 95th percentile spread for each UTC hour, in your browser.',
    lead: 'The spread on a contract page is a typical figure. Your own tick export shows what your broker actually quoted, and when it widened.',
    sections: [
      ['Export ticks from MT5', `<ol>
        <li>In MetaTrader 5, open <b>View</b>, then <b>Symbols</b> (Ctrl+U), and choose the <b>Ticks</b> tab.</li>
        <li>Pick the symbol and a date range, then <b>Request</b> and <b>Export Ticks</b>.</li>
      </ol>
      <p>Split the export where the broker's clock changes for daylight saving.</p>`],
      ['Measure it', `<ol>
        <li>Open <a href="${site}/#market">TradingRail</a> and choose <b>Check my broker spread</b>.</li>
        <li>Choose the file, enter the broker's offset in minutes east of UTC and, if the file has none, the symbol.</li>
        <li>Read the median and 95th percentile for each hour, and the number of quotes behind it. An hour with very few quotes is weak evidence.</li>
      </ol>
      <p>The ticks stay on your device and the review is cleared when you close it. You can export an anonymized summary for the Open Broker Spread Index.</p>`]
    ],
    cta: [`${site}/#market`, 'Check my broker spread']
  }
]

const face = (file, weight) => `@font-face{font-family:Barlow;font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${readFileSync(new URL('../app/'+file+'.woff2', import.meta.url)).toString('base64')}) format("woff2")}`
const css = `${face('barlow-regular', 400)}${face('barlow-semibold', 600)}
*{box-sizing:border-box}body{margin:0;background:#fff;color:#0f1a2e;font:17px/1.6 Barlow,"Segoe UI",system-ui,sans-serif;font-synthesis:none}
header{background:#0d192e}nav,main,footer{width:min(760px,100%);margin:auto;padding-inline:20px}nav{display:flex;justify-content:space-between;align-items:center;min-height:56px}
nav a{color:#fff;text-decoration:none;line-height:44px}nav a:first-child{font-size:22px;font-weight:600}nav a:hover{text-decoration:underline}a{color:#2157e6;text-underline-offset:2px}
b{font-weight:600}h1{font-size:clamp(28px,5vw,38px);font-weight:600;line-height:1.18;margin:36px 0 14px}h2{font-size:22px;font-weight:600;line-height:1.3;margin:32px 0 8px;padding-top:20px;border-top:1px solid #dfe3ea}.lead{font-size:19px;color:#3c4860}
ol,ul{padding-left:22px}li{margin:6px 0}code{background:#edf0f5;padding:1px 5px;border-radius:3px;font-size:15px;overflow-wrap:anywhere}:focus-visible{outline:2px solid #2157e6;outline-offset:2px}nav :focus-visible{outline-color:#fff}
.cta{display:inline-block;margin:28px 0 10px;padding:9px 20px;border-radius:3px;background:#2157e6;color:#fff;font-weight:600;text-decoration:none}.cta:hover{background:#163f9f}
.cards{list-style:none;padding:0;border-top:1px solid #dfe3ea}.cards li{border-bottom:1px solid #dfe3ea;padding:16px 0;margin:0}.cards a{font-weight:600;font-size:19px}.cards p{margin:4px 0 0;color:#3c4860}
footer{color:#3c4860;font-size:15px;margin-top:44px;padding-block:20px 40px;border-top:1px solid #dfe3ea}`

const policy = `default-src 'none'; style-src 'sha256-${createHash('sha256').update(css).digest('base64')}'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'`

function page({ path, title, description, body }) {
  const url = site + path
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site}/og.png">
<meta name="twitter:card" content="summary_large_image">
<title>${esc(title)} · TradingRail</title>
<style>${css}</style>
</head>
<body>
<header><nav><a href="${site}/">TradingRail</a><a href="${site}/guides/">Guides</a></nav></header>
<main>
${body}
</main>
<footer>TradingRail is free, open-source research software. It places no orders and gives no investment advice. Past and simulated results cannot predict future returns. <a href="https://github.com/naimkatiman/tradingrail">Source on GitHub</a></footer>
</body>
</html>
`
}

export function guidePage(g) {
  const body = `<article>
<h1>${esc(g.title)}</h1>
<p class="lead">${esc(g.lead)}</p>
${g.sections.map(([h, html]) => `<h2>${esc(h)}</h2>\n${html}`).join('\n')}
<a class="cta" href="${g.cta[0]}">${esc(g.cta[1])}</a>
<p>Your files are read in your browser and never sent anywhere.</p>
</article>`
  return page({ path: `/guides/${g.slug}/`, title: g.title, description: g.description, body })
}

export function guideIndex() {
  const body = `<h1>TradingRail guides</h1>
<p class="lead">Short how-tos for checking your own trading with files you already have from TradingView, MetaTrader 5 or Telegram.</p>
<ul class="cards">${guides.map(g => `<li><a href="${site}/guides/${g.slug}/">${esc(g.title)}</a><p>${esc(g.description)}</p></li>`).join('')}</ul>`
  return page({ path: '/guides/', title: 'Guides', description: 'How to check a TradingView backtest, your MT5 history, a Telegram signal channel and your broker\'s spreads with TradingRail, free in your browser.', body })
}
