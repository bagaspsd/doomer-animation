// Step: qa. Score the test clip with scripts/qa/score.py (agent "qa") and store the verdict; the full render refuses to start on a FAIL.
// Without score.py a small STUB scorer (scripts/pipeline/qa_stub.py) reports the basic numbers and never says PASS.
import path from 'node:path';
import { P, readJson, exists, mkdir, log, warn, die, detectKit, python, run, markStep, rel } from './lib/common.mjs';

export async function qaStep(s, o = {}) {
  const clip = path.join(s.paths.test, 'test.mp4');
  if (!exists(clip)) die('no test clip yet: run testclip first');
  const kit = detectKit();
  mkdir(s.paths.qa);
  const win = readJson(path.join(s.paths.test, 'window.json'), {});
  const args = kit.qa ? [P('scripts/qa/score.py'), clip, '--audio', s.paths.mix, '--words', s.paths.words, '--out', s.paths.qa, '--test-clip'] : [P('scripts/pipeline/qa_stub.py'), clip, '--out', s.paths.qa];
  if (!kit.qa) warn('scripts/qa/score.py is not in the tree: STUB scorer (numbers only, no verdict beyond sanity).');
  const code = await run(python(), args, { env: { PYTHONPATH: P('scripts/qa') } });
  const verdict = code === 0 ? 'PASS' : code === 1 ? 'WARN' : 'FAIL';
  log(`qa: ${kit.qa ? 'scripts/qa/score.py' : 'STUB'} verdict ${verdict} (exit ${code}) for ${win.from}-${win.to} s; report in ${rel(s.paths.qa)}`);
  markStep(s, 'qa', { verdict, exit: code, engine: kit.qa ? 'score.py' : 'stub', clip: rel(clip) });
  if (verdict === 'FAIL' && !o.force) warn('the full render will refuse to start until the QA passes (or use render --ignore-qa)');
}
