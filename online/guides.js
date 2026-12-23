// Static how-to guides for the hosted site. Plain HTML with one hashed style
// block: no script, no external request, nothing read from the visitor.
import { createHash } from 'node:crypto'

const site = 'https://tradingrail.com'
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

export const guides = [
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
      <p>Calls written like <code>BUY XAUUSD @ 2500 SL 2490 TP 2520</code> are read. Replies, entry zones and several targets are skipped and counted, so nothing disappears silently.</p>`],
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

const css = `*{box-sizing:border-box}body{margin:0;background:#f4f6fb;color:#14233c;font:16px/1.6 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
header{background:linear-gradient(115deg,#13274b,#0c172c)}nav,main,footer{width:min(760px,92%);margin:auto}nav{display:flex;justify-content:space-between;align-items:center;min-height:64px}
nav a{color:#dce8ff;font-weight:600;text-decoration:none}nav a:first-child{color:#fff;font-size:20px}a{color:#2d4fae;text-underline-offset:3px}
h1{font-size:clamp(28px,5vw,40px);line-height:1.15;letter-spacing:-.02em;margin:40px 0 14px}h2{font-size:21px;margin:34px 0 8px}.lead{font-size:18px;color:#33476a}
ol,ul{padding-left:22px}li{margin:6px 0}code{background:#e6ebf5;padding:1px 5px;border-radius:5px;font-size:14px}
.cta{display:inline-block;margin:30px 0 10px;padding:12px 22px;border-radius:999px;background:#1f4fd8;color:#fff;font-weight:650;text-decoration:none}
.cards{list-style:none;padding:0}.cards li{background:#fff;border:1px solid #dfe5f0;border-radius:14px;padding:16px 18px;margin:12px 0}.cards a{font-weight:650;font-size:18px}
footer{color:#5b6b85;font-size:14px;margin-top:48px;padding:20px 0 40px;border-top:1px solid #dfe5f0}`

const policy = `default-src 'none'; style-src 'sha256-${createHash('sha256').update(css).digest('base64')}'; img-src data:; base-uri 'none'; form-action 'none'; object-src 'none'`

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
<p class="lead">Short how-tos for checking your own trading with files you already have from MetaTrader 5 or Telegram.</p>
<ul class="cards">${guides.map(g => `<li><a href="${site}/guides/${g.slug}/">${esc(g.title)}</a><p>${esc(g.description)}</p></li>`).join('')}</ul>`
  return page({ path: '/guides/', title: 'Guides', description: 'How to check your MT5 history, a Telegram signal channel and your broker\'s spreads with TradingRail, free in your browser.', body })
}
