// Pre-delivery check: scan a rendered picture for black / blank frames. Exit 1 (and list the seconds) if any.
//   node scripts/check-frames.mjs out/coup/picture.mp4
// Works with Remotion's own (reduced) ffmpeg: it decodes every frame to 36x64 grey (avi/rawvideo) and measures in JS.
// A legit frame is never near-black in the lower band (table / floor / characters); a black frame is also flagged.
// An unreadable / empty result is a FAILURE (never a silent pass).
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const file = process.argv[2];
const W = 36, H = 64, tmp = join(tmpdir(), `chk_${process.pid}.avi`);
const args = ['-v', 'error', '-y', '-i', file, '-vf', `scale=${W}:${H}`, '-pix_fmt', 'gray', '-c:v', 'rawvideo', '-f', 'avi', tmp];
const win = process.platform === 'win32';
const r = process.env.FFMPEG ? spawnSync(process.env.FFMPEG, args, { encoding: 'utf8' }) : spawnSync(win ? 'npx.cmd' : 'npx', ['remotion', 'ffmpeg', ...args], { encoding: 'utf8', shell: win });
let buf;
try { buf = readFileSync(tmp); } catch { console.log('CHECK FAILED: ffmpeg produced nothing\n' + (r.stderr || '').slice(-400)); process.exit(2); }
try { rmSync(tmp); } catch {}
const N = W * H, band = [Math.floor(H * 0.72), Math.floor(H * 0.92)];
const lower = [], whole = [];
for (let p = 12; p + 8 <= buf.length; ) {
  const tag = buf.toString('latin1', p, p + 4), size = buf.readUInt32LE(p + 4);
  if (/^\d\d(db|dc)$/.test(tag) && size === N) {
    let sl = 0, nl = 0, sa = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = buf[p + 8 + y * W + x]; sa += v; if (y >= band[0] && y < band[1]) { sl += v; nl++; } }
    lower.push(sl / nl); whole.push(sa / N); p += 8 + size + (size & 1);
  } else if (tag === 'LIST' ) { p += 12; } else { p += 8 + size + (size & 1); }
}
if (lower.length < 10) { console.log(`CHECK FAILED: only ${lower.length} frames could be read`); process.exit(2); }
const dark = lower.map((v, i) => v < 24 || whole[i] < 18); // limited-range black is ~16
const bad = [];
for (let i = 0; i < dark.length; i++) if (dark[i] && (i + 1 >= dark.length || dark[i + 1] || (i > 0 && dark[i - 1]))) bad.push(i);
const secs = [...new Set(bad.map((i) => Math.floor(i / 60)))];
console.log(`checked ${lower.length} frames, ${bad.length} black`);
if (bad.length) { console.log('BLACK FRAMES at seconds: ' + secs.join(', ')); process.exit(1); }
