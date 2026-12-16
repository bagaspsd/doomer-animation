"""Build the Windows render kit for one story: <id>-windows.zip (software GL only, one double-click: RENDER.bat).

python scripts/pipeline/make_winpack.py --root <project> --id <story id> --film <folder> --comp <Composition> --mix <mix.wav> --out <zip>

Contents: src, scripts, template, public, story/<id> (story.json, cast.json, beats.md, build/{plan,words,beats,mix}), package.json,
package-lock.json, tsconfig.json, remotion.config.ts, mix.wav, RENDER.bat, README_WINDOWS.txt (CRLF). Excluded: node_modules, out, teardown,
__pycache__, the other stories' build folders, voice source recordings of other stories, *.mp4.
"""
import os, sys, zipfile, re

def arg(n):
    return sys.argv[sys.argv.index(n) + 1]

root, sid, film, comp, mix, out = arg('--root'), arg('--id'), arg('--film'), arg('--comp'), arg('--mix'), arg('--out')
top = f'{sid}-windows'
EXC_DIRS = {'node_modules', 'out', 'teardown', '__pycache__', '.git', 'scratch', 'voice_raw'}
TEXT = ('.bat', '.txt')

def crlf(b):
    return re.sub(rb'\r?\n', b'\r\n', b)

def tmpl(name):
    s = open(os.path.join(root, 'template', 'windows', name), 'rb').read().decode('utf8')
    s = s.replace('__COMP__', comp).replace('__FILM__', film).replace('__ID__', sid)
    return crlf(s.encode('utf8'))

os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
if os.path.exists(out):
    os.remove(out)
n = 0
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    def add(path, arc):
        global n
        z.write(path, f'{top}/{arc}')
        n += 1
    for f in ('package.json', 'package-lock.json', 'tsconfig.json', 'remotion.config.ts'):
        add(os.path.join(root, f), f)
    for d in ('src', 'scripts', 'template', 'public', os.path.join('story', sid)):
        for dp, dn, fn in os.walk(os.path.join(root, d)):
            dn[:] = [x for x in dn if x not in EXC_DIRS]
            rel = os.path.relpath(dp, root)
            # only this story's build products that the render needs
            if rel.startswith(os.path.join('story', sid, 'build')):
                dn[:] = []
                continue
            for f in sorted(fn):
                if f.endswith('.mp4') or f.endswith('.pyc'):
                    continue
                add(os.path.join(dp, f), os.path.join(rel, f).replace(os.sep, '/'))
    b = os.path.join(root, 'story', sid, 'build')
    for f in ('plan.json', 'beats.json', 'state.json'):
        if os.path.exists(os.path.join(b, f)):
            add(os.path.join(b, f), f'story/{sid}/build/{f}')
    add(mix, 'mix.wav')
    add(mix, f'story/{sid}/build/mix.wav')
    for name in ('RENDER.bat', 'README_WINDOWS.txt'):
        z.writestr(f'{top}/{name}', tmpl(name))
        n += 1
print(out, round(os.path.getsize(out) / 1e6, 1), 'MB,', n, 'files')
