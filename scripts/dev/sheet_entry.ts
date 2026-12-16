import { drawStumble, SPECS, Outfit } from '../../src/engine/stumbledraw';
(window as any).drawSheet = (poses: any[]) => {
  const outfits: Outfit[] = ['fabio','lookout','crew','boss'];
  const cv = document.getElementById('c') as HTMLCanvasElement;
  cv.width = 1024*outfits.length/2; cv.height = 1024*poses.length/2;
  const c = cv.getContext('2d')!;
  c.fillStyle='#e9e4da'; c.fillRect(0,0,cv.width,cv.height);
  const tmp = document.createElement('canvas'); tmp.width=1024; tmp.height=1024;
  const tc = tmp.getContext('2d')!;
  poses.forEach((p,row)=>outfits.forEach((o,col)=>{ drawStumble(tc, SPECS[o], p); c.drawImage(tmp, col*512, row*512, 512, 512); }));
};
