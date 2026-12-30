#!/bin/bash
# From the renders in $1 to the pictures the bot ships, in $2. Leaves out what isn't rendered yet.
cd "$(dirname "$0")" || exit 1; mkdir -p "$2"
one() { [ -s "$1" ] && node finish.mjs "$1" "$2" "$3" "$4"; }
for c in XRP BTC ETH SOL CRYPTO USD; do f=$c; [ $c = USD ] && f='$'
  CHART=down FIRE=1 one "$1/coin_${f}_break.png" "$2/coin-break-$c.webp" '#ffa336' 945,330
  CHART=up one "$1/coin_${f}_rise.png" "$2/coin-rise-$c.webp" '#ffd97a' 940,190
done
one "$1/chart_crash.png" "$2/chart-crash.webp" '#ff5a3c' 1130,560; one "$1/chart_climb.png" "$2/chart-climb.webp" '#8dff9a' 1090,120
while read -r n color at; do one "$1/$n.png" "$2/$n.webp" "$color" "$at"; done <<'L'
gavel #ffc04a 880,470
phone #ff5a3c 950,330
vault #ffc04a 900,360
chip #6fd0ff 900,380
laptop #ff4a3c 1000,220
padlock #7fd0ff 880,440
key #ffc04a 790,160
tools #ffb04a 980,200
bulb #ffb04a 1000,190
globe #8fd0ff 1010,360
clock #ff6a3c 880,70
paper #ff9a4a 1080,470
L
exit 0
