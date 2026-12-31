// Nearest rank over observed ticks. Only sort scratch arrays, never the source data.
function distribution(prices) {
  prices.sort((a,b)=>a-b)
  const count = prices.length
  return {count,median:prices[Math.ceil(count/2)-1],p95:prices[Math.ceil(count*95/100)-1]}
}

export function spreadStats(market, units) {
  if (market?.step !== 0 || !Array.isArray(market.bars) || !market.bars.length) {
    throw Error('Choose a bid/ask tick export to measure observed spreads.')
  }
  if (!Number.isFinite(units) || units < 1 || units > 100_000_000) {
    throw Error('Enter between 1 and 100,000,000 base units.')
  }

  const all = [], hours = Array.from({length:24},()=>[])
  let previous = -Infinity
  for (const {t,bid,ask} of market.bars) {
    if (!Number.isSafeInteger(t) || t <= previous || !Number.isFinite(bid) || bid <= 0 ||
        !Number.isFinite(ask) || ask < bid || !Number.isFinite((ask-bid)*units)) {
      throw Error('Use strictly increasing tick times and valid bid and ask prices.')
    }
    const hour = new Date(t).getUTCHours()
    if (!Number.isFinite(hour)) throw Error('Invalid tick date.')
    previous = t
    const spread = ask-bid
    all.push(spread)
    hours[hour].push(spread)
  }
  const byHour = hours.flatMap((prices,hour)=>prices.length ? [{hour,...distribution(prices)}] : [])
  const {count,median,p95} = distribution(all)
  return {count,median,p95,peak:all[count-1],typicalCost:median*units,tailCost:p95*units,byHour}
}
