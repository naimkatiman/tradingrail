#!/usr/bin/env bash
# Screenshot every top-level view of the offline build at desktop and phone sizes
# with the runner's preinstalled Chrome. No npm packages are installed.
set -euo pipefail
out=${1:-shots}
mkdir -p "$out"
chrome=$(command -v google-chrome || command -v chromium || command -v chromium-browser)
file="file://$PWD/dist/TradingRail.html"
routes=("signals" "lab" "journal" "risk" "replay" "market")
for size in "1440,960:desk" "390,844:phone"; do
  dims=${size%%:*}; tag=${size##*:}
  for r in "${routes[@]}"; do
    for mode in "" "?lite=1"; do
      name="$tag-$r${mode:+-lite}"
      "$chrome" --headless=new --no-sandbox --hide-scrollbars --use-angle=swiftshader --enable-unsafe-swiftshader \
        --window-size="$dims" --virtual-time-budget=8000 --screenshot="$out/$name.png" "$file$mode#$r" 2>/dev/null || echo "FAILED $name"
    done
  done
  "$chrome" --headless=new --no-sandbox --window-size="$dims" --virtual-time-budget=8000 --dump-dom "$file#signals" > "$out/$tag-signals.html" 2>/dev/null || true
done
ls -la "$out"
