// A tiny strategy for trying `tradingrail peek --run`. Copy the two environment variables into
// your own script: read prices from $TRADINGRAIL_PRICES, write signals to $TRADINGRAIL_SIGNALS.
//
//   npx tradingrail template prices XAUUSD > prices.csv
//   npx tradingrail peek --run "node examples/peek-strategy.mjs" --prices prices.csv
//   npx tradingrail peek --run "node examples/peek-strategy.mjs peek" --prices prices.csv
//
// The first run is clean. The second decides each trade with the next bar's close, the most
// common look-ahead bug, and the check catches it.
import { readFileSync, writeFileSync } from 'node:fs'

const peek = process.argv[2] === 'peek'
const [header, ...lines] = readFileSync(process.env.TRADINGRAIL_PRICES, 'utf8').trim().split(/\r?\n/)
const col = Object.fromEntries(header.split(',').map((name, i) => [name.trim().toLowerCase(), i]))
const rows = lines.map(line => line.split(','))
const close = i => Number(rows[i][col.close])
const out = ['id,time,symbol,side,entry,stop,target']
for (let i = 1; i < rows.length - (peek ? 1 : 0); i += 7) {
  const up = peek ? close(i + 1) > close(i) : close(i) > close(i - 1)
  const entry = close(i), risk = 3
  out.push(['S' + i, rows[i][col.time], rows[i][col.symbol], up ? 'BUY' : 'SELL', entry,
    up ? entry - risk : entry + risk, up ? entry + 2 * risk : entry - 2 * risk].join(','))
}
writeFileSync(process.env.TRADINGRAIL_SIGNALS, out.join('\n') + '\n')
