import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FILMS } from './films';
import { FilmEngine } from './types';
import { Captions } from './Captions';
import { SpeedLines } from './SpeedLines';

export interface FilmProps {
  film: string; // a FilmDef id
  quality: number; // 0: one subframe per frame (stills, previews); 1: each shot's motion blur
  scale: number; // render scale (0.5 for quick drafts; measure at 1, see references/loop.md)
  captions: boolean;
  audio: boolean;
  [key: string]: unknown;
}

let fontsReady: Promise<void> | null = null;
/** Open fonts only (SIL OFL, licences in public/fonts): Inter for in-world text, Archivo Black for captions. */
export function loadFonts() {
  if (!fontsReady) {
    const faces = [
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Bold.ttf')}) format('truetype')`, { weight: '700' }),
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Black.ttf')}) format('truetype')`, { weight: '900' }),
      new FontFace('CapSans', `url(${staticFile('fonts/ArchivoBlack-Regular.ttf')}) format('truetype')`, { weight: '900' }),
    ];
    fontsReady = Promise.all(faces.map((f) => f.load())).then((fs) => {
      for (const f of fs) (document.fonts as unknown as { add: (f: FontFace) => void }).add(f);
    });
  }
  return fontsReady;
}

export const FilmPlayer: React.FC<FilmProps> = ({ film: id, quality, scale, captions, audio, thumbCam }) => {
  const film = FILMS.find((f) => f.id === id);
  if (!film) throw new Error(`No film "${id}" in src/films/index.ts`);
  // a thumbnail's own camera ({ pos, tgt, fov }), read by an engine's renderShot if it supports one
  (globalThis as { __thumbCam?: unknown }).__thumbCam = thumbCam ?? null;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const mirrorRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<FilmEngine | null>(null);
  const [init] = useState(() => delayRender(`Building ${id}`));
  const first = useRef(true);

  useEffect(() => {
    let e: FilmEngine | null = null;
    loadFonts()
      .then(() => film.create(canvas.current!, { width, height, scale }))
      .then((x) => {
        e = x;
        setEngine(x);
      })
      .catch((err) => cancelRender(err));
    return () => e?.dispose();
  }, [film, width, height, scale]);

  useLayoutEffect(() => {
    if (!engine) return;
    const h = delayRender(`frame ${frame}`);
    try {
      engine.frame(frame / fps, fps, quality);
    } catch (err) {
      cancelRender(err);
    }
    // a real GPU queues its work: make sure the whole frame is finished before Remotion takes the screenshot
    // (otherwise the bottom of the picture can come out black)
    try {
      const gl = canvas.current?.getContext('webgl2') as WebGL2RenderingContext | null;
      if (gl) {
        gl.finish();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        // On a real GPU the page compositor can screenshot the WebGL canvas half-presented (black bottom).
        // So copy the finished frame into a plain 2D canvas (CPU pixels) and show that one instead.
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
        const mirror = mirrorRef.current;
        if (mirror && !/swiftshader|software|llvmpipe/i.test(name)) {
          const w = gl.drawingBufferWidth, hh = gl.drawingBufferHeight;
          if (mirror.width !== w || mirror.height !== hh) { mirror.width = w; mirror.height = hh; }
          const px = new Uint8Array(w * hh * 4);
          gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const img = new ImageData(w, hh);
          const row = w * 4;
          for (let y = 0; y < hh; y++) img.data.set(px.subarray((hh - 1 - y) * row, (hh - y) * row), y * row);
          mirror.getContext('2d')!.putImageData(img, 0, 0);
          mirror.style.display = 'block';
        }
      }
    } catch {
      /* software GL: nothing to wait for */
    }
    requestAnimationFrame(() => requestAnimationFrame(() => continueRender(h)));
    if (first.current) {
      first.current = false;
      continueRender(init);
    }
  }, [engine, frame, fps, quality, init]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <canvas ref={canvas} width={width} height={height} style={{ width, height }} />
      <canvas ref={mirrorRef} width={width} height={height} style={{ width, height, position: 'absolute', left: 0, top: 0, display: 'none' }} />
      <SpeedLines bursts={film.bursts ?? []} />
      {film.overlay ? <film.overlay t={frame / fps} /> : null}
      {captions ? <Captions words={film.words} style={film.captions} /> : null}
      {audio && film.voice ? <Audio src={staticFile(film.voice)} /> : null}
    </AbsoluteFill>
  );
};
