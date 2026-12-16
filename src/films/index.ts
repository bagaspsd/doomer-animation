import { FilmDef } from '../types';
import { coup } from './coup';
import { titanic } from './titanic';
import { titanicR8, titanicR10, motionTest, titanicR11 } from './titanic2';
import { mill } from './mill';
import { ww1Room } from './ww1/room_demo';
import { starterDay, starterNight } from './starter';
import { ww1Map } from './ww1';
import { ww1Cast } from './ww1/castdemo';
import { carTest } from './ww1/_cartest';
import { ww1Street } from './ww1/street_film';

export const FILMS: FilmDef[] = [ww1Street, carTest, titanicR8, titanicR10, titanicR11, motionTest, titanic, coup, mill, starterDay, starterNight, ww1Room, ww1Cast, ww1Map];
