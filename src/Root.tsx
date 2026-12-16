import React from 'react';
import { Composition } from 'remotion';
import { FilmPlayer, FilmProps } from './Film';
import { FILMS } from './films';

/** The whole film runs at 60 fps: every time in the film code is in seconds, so nothing else cares. */
export const FPS = 60;

// One 9x16 composition per film, 60 fps, as long as its narration.
export const RemotionRoot: React.FC = () => (
  <>
    {FILMS.map((f) => (
      <Composition
        key={f.id}
        id={f.id}
        component={FilmPlayer}
        durationInFrames={Math.round(f.duration * FPS)}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={{ film: f.id, quality: 0, scale: 1, captions: true, audio: false } as FilmProps}
      />
    ))}
  </>
);
