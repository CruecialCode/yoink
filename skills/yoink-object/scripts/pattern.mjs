import { readFileSync, writeFileSync } from 'node:fs';
import { pattern } from './plane.mjs';

function drawing({ outline, folds, scale }, [w, h]) {
  const width = Math.max(120, w + 20),
    height = h + 34;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">
<title>Flat pattern · Print at 100%. Verify the bar before cutting.</title>
<g transform="translate(10 10)" fill="none" stroke-width="0.28">
  <defs><clipPath id="cut"><polygon points="${outline.join(' ')}"/></clipPath></defs>
  <polygon points="${outline.join(' ')}" stroke="#171513"/>
  <g clip-path="url(#cut)" stroke="#9b4300" stroke-dasharray="2 1">
    ${folds.map((line) => '<polyline points="' + line.join(' ') + '"/>').join('\n    ')}
  </g>
</g>
<g transform="translate(10 ${h + 19})" font-family="sans-serif" fill="#171513" font-size="3">
  <path d="M0 0h50 M0 -2v4 M50 -2v4" stroke="#171513" stroke-width=".25"/>
  <text x="54" y="1">50 mm · Print at 100%</text>
  <text y="8">${scale === 'checked' ? 'Scale check passed' : 'UNCHECKED SCALE'} · Solid cut · Dashed fold</text>
</g>
</svg>\n`;
}

try {
  const [input, output, ...rest] = process.argv.slice(2);
  if (!input || rest.length || (output && !output.endsWith('.svg')))
    throw new Error('Usage: node pattern.mjs photo.json [new.svg]');
  const data = JSON.parse(readFileSync(input, 'utf8'));
  const result = pattern(data);
  if (result.scale === 'failed') {
    console.error('Check missed. Recheck the plane and measurements before printing.');
    process.exitCode = 1;
  } else if (output) writeFileSync(output, drawing(result, data.mm), { flag: 'wx' });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
