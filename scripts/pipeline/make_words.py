"""Step 2: word timestamps for the narration with faster-whisper (local, CPU, free).

python scripts/pipeline/make_words.py <voice.wav> <out words.json> [--model small.en|medium] [--script script.txt] [--lang en]

Writes [{w, s, e, p}] (word, start, end, punctuation after it) like every film in src/films/*/words.json. With a script.txt
the words Whisper hears are matched to the script (difflib) so captions keep the script's spelling and punctuation; a
word Whisper got wrong keeps the script's text and Whisper's timing. Also prints a coverage line so a bad take is noticed.
"""
import difflib, json, re, subprocess, sys
import numpy as np


def arg(name, d=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else d


def main():
    voice, out = sys.argv[1], sys.argv[2]
    model_name, lang = arg('--model', 'small.en'), arg('--lang', 'en')
    from faster_whisper import WhisperModel
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', voice, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
    audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
    m = WhisperModel(model_name, device='cpu', compute_type='int8')
    segs, _ = m.transcribe(audio, word_timestamps=True, vad_filter=False, language=lang)
    words = []
    for s in segs:
        for w in s.words:
            mm = re.match(r"\s*([\w'’-]+)(\W*)", w.word)
            if mm:
                words.append({'w': mm.group(1), 's': round(w.start, 3), 'e': round(w.end, 3), 'p': mm.group(2).strip()})
    # whisper sometimes returns overlapping/zero-length words: make times monotonic
    for i, w in enumerate(words):
        if i and w['s'] < words[i - 1]['e']:
            w['s'] = words[i - 1]['e']
        if w['e'] <= w['s']:
            w['e'] = round(w['s'] + 0.08, 3)
    sp = arg('--script')
    if sp:
        toks = re.findall(r"([\w'’-]+)([^\w\s'’-]*)", open(sp, encoding='utf-8').read())
        norm = lambda s: re.sub(r'[^\w]', '', s.lower())
        sm = difflib.SequenceMatcher(a=[norm(w['w']) for w in words], b=[norm(t[0]) for t in toks], autojunk=False)
        for tag, a0, a1, b0, b1 in sm.get_opcodes():
            if tag in ('equal', 'replace') and a1 - a0 == b1 - b0:
                for k in range(a1 - a0):
                    words[a0 + k]['w'], words[a0 + k]['p'] = toks[b0 + k]
        print(f'matched to script: {sm.ratio() * 100:.0f}% of words the same')
    json.dump(words, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', voice], capture_output=True, text=True).stdout.strip())
    talk = sum(w['e'] - w['s'] for w in words)
    print(json.dumps(dict(words=len(words), voice_s=round(dur, 2), talk_pct=round(100 * talk / dur, 1), wpm=round(len(words) / dur * 60, 1))))


if __name__ == '__main__':
    main()
