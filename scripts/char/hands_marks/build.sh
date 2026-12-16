#!/bin/bash
# build.sh <entry.ts> <out-name>  -> bundles to work/<out>.html and screenshots it
cd "$(dirname "$0")/../../.."
ENTRY=$1; OUT=$2; W=${3:-1100}; H=${4:-700}
node_modules/.bin/esbuild "$ENTRY" --bundle --format=iife --outfile=../work/$OUT.js --log-level=error || exit 1
echo "<body style='margin:0'><canvas id=c width=$W height=$H></canvas><script src='$OUT.js'></script>" > ../work/$OUT.html
google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --allow-file-access-from-files --window-size=$W,$H --screenshot=../work/$OUT.png file://$(realpath ../work/$OUT.html) >/dev/null 2>&1
