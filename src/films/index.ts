import { FilmDef } from '../types';
import { coup } from './coup';
import { titanic } from './titanic';
import { titanicR8, titanicR10, motionTest, titanicR11 } from './titanic2';
import { mill } from './mill';
import { ww1Room, ww1Zap } from './ww1/room_demo';
import { starterDay, starterNight } from './starter';
import { ww1Map } from './ww1';
import { ww1Cast } from './ww1/castdemo';
import { ww1Street } from './ww1/street_film';
import { ww1Episode } from './ww1/film_ww1';
import { runHall } from './run/hall_demo';
import { runCast } from './run/castdemo';
import { runIsland, runFarm } from './run/run_demo';
import { runEpisode } from './run/film_run';

export const FILMS: FilmDef[] = [runEpisode, runIsland, runFarm, ww1Episode, ww1Street, titanicR8, titanicR10, titanicR11, motionTest, titanic, coup, mill, starterDay, starterNight, ww1Room, ww1Zap, ww1Cast, ww1Map, runCast, runHall];
