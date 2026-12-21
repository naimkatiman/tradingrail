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
# Checkup on a Kuala Lumpur clock, where entry windows read in UTC+08:00.
for size in "1440,960:desk" "390,844:phone"; do
  dims=${size%%:*}; tag=${size##*:}
  for mode in "" "?lite=1"; do
    TZ=Asia/Kuala_Lumpur "$chrome" --headless=new --no-sandbox --hide-scrollbars --use-angle=swiftshader --enable-unsafe-swiftshader \
      --window-size="$dims" --virtual-time-budget=8000 --screenshot="$out/$tag-journal-kl${mode:+-lite}.png" "$file$mode#journal" 2>/dev/null || echo "FAILED kl $tag"
  done
done
# Hosted guide pages, when the hosted build exists.
if [ -d dist/public/guides ]; then
  for size in "1440,960:desk" "390,844:phone"; do
    dims=${size%%:*}; tag=${size##*:}
    for page in dist/public/guides/index.html dist/public/guides/*/index.html; do
      slug=$(basename "$(dirname "$page")")
      "$chrome" --headless=new --no-sandbox --hide-scrollbars --window-size="$dims" --virtual-time-budget=3000 \
        --screenshot="$out/$tag-guide-$slug.png" "file://$PWD/$page" 2>/dev/null || echo "FAILED guide $slug"
    done
  done
fi
ls -la "$out"
