import { P, python, run } from './common.mjs';
/** run one of scripts/pipeline/*.py with the right interpreter */
export const runPy = (script, args, o = {}) => run(python(), [P('scripts/pipeline', script), ...args], o);
