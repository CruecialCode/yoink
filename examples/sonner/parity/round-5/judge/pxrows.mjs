// Print one pixel column of two images at given rows. usage: node pxrows.mjs a.png b.png x y1,y2,...
import { load, px } from './img.mjs';
const [a, b, x, ys] = process.argv.slice(2);
const A = load(a), B = load(b);
for (const y of ys.split(',').map(Number)) console.log(y, 'a', px(A, Number(x), y).slice(0, 3).join(','), 'b', px(B, Number(x), y).slice(0, 3).join(','));
