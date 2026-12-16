// One call that loads the whole traced character library (heads, bodies, costumes, historical layers) before the first frame.
// base = the public URL prefix of public/char (Remotion: staticFile('char')).
import { loadLibrary } from './lib';
import { loadBodyLib } from './body';
import { loadCostumeLibrary } from './costume';
import { openLayerLibrary, preloadAll, setNpcLibrary } from './npc';

let done: Promise<void> | null = null;
export function initCharacters(base: string) {
  if (!done) {
    done = (async () => {
      for (const k of ['wojak', 'npc'] as const) {
        await loadLibrary(k, `${base}/${k}`);
        try { await loadLibrary(k, `${base}/${k}/exprs`); } catch { /* optional extra expressions */ }
      }
      await loadBodyLib(base);
      await loadCostumeLibrary(base);
      const lib = await openLayerLibrary(`${base}/layers/`);
      await preloadAll(lib, `${base}/layers/`);
      setNpcLibrary(lib);
    })();
  }
  return done;
}
