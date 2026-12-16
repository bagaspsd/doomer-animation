#!/usr/bin/env bash
# Resumable render: renders 240-frame chunks to out/<film>/<name>_parts/, skips finished ones, joins them at the end.
# usage: source env.sh; bash scripts/render-chunks.sh Coup coup v4 <totalFrames>
set -e
ID=$1; FILM=$2; NAME=$3; N=$4; CH=${5:-240}
D=out/$FILM/${NAME}_parts; mkdir -p $D
for ((s=0; s<N; s+=CH)); do
  e=$((s+CH-1)); [ $e -ge $N ] && e=$((N-1))
  f=$D/$(printf %05d $s).mp4
  [ -e $f.ok ] && continue
  node scripts/render.mjs --id $ID --film $FILM --name ${NAME}_parts/$(printf %05d $s) --from $s --to $e --quality ${Q:-1} --concurrency ${CONC:-2} > $D/log_$s.txt 2>&1 && touch $f.ok
done
ls $D/*.mp4 | sed "s|^|file '$PWD/|;s|$|'|" > $D/list.txt
FF=$(command -v ffmpeg || echo "npx remotion ffmpeg")
$FF -y -f concat -safe 0 -i $D/list.txt -c copy out/$FILM/$NAME.mp4
echo JOINED
