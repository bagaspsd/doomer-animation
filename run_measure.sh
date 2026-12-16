source /home/user/coup-short/env.sh
cd /home/user/coup-short
for i in 1 2 3; do $PY -I $S/measure.py teardown/ref$i && $PY -I $S/listen.py teardown/ref$i; done
$PY -I $S/compare.py teardown/ref1 teardown/ref2 teardown/ref3 --out teardown/compare.md
echo ALLDONE
