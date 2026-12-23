import { letters } from './letters.mjs';
import { color } from '../../skills/yoink-design/scripts/grade.mjs';
import { at } from '../../skills/yoink-motion/scripts/spring.mjs';
import { play } from '../../skills/yoink-sound/scripts/play.mjs';
import { keyboard } from '../notes/voice.mjs';
import { exampleSpring } from '../movement/example.mjs';
import { referencePair } from '../color/pair.mjs';
import { download, embed, licenseText, onSave } from '../transfer.mjs';

const source = (name) => new URL(name, import.meta.url).href;
const assets = ['keys.webp', 'shadows.webp'].map(source);

async function share(options) {
  const modules = {
    letters: 'letters.mjs',
    keyboard: '../notes/voice.mjs',
    color: '../../skills/yoink-design/scripts/grade.mjs',
    at: '../../skills/yoink-motion/scripts/spring.mjs',
    play: '../../skills/yoink-sound/scripts/play.mjs'
  };
  const code = await Promise.all(
    Object.entries(modules).map(
      async ([name, file]) =>
        'import { ' + name + ' } from "' + (await embed(source(file), 'text/javascript')) + '";'
    )
  );
  const images = await Promise.all(assets.map((url) => embed(url, 'image/webp')));
  const license = await licenseText();
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Play Yoink</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f4ece1;color:#191007;display:grid;grid-template-rows:auto 1fr auto;min-height:100svh;font:500 clamp(16px,1.5vw,28px) system-ui,sans-serif;letter-spacing:-.035em}
header,footer{padding:min(3vw,4svh) 5vw;display:flex;justify-content:space-between;align-items:center;gap:1em}
h1{font-size:1em;font-weight:600;margin:0}
a{color:inherit;text-underline-offset:.24em}
main{place-self:center;width:min(100%,174svh);position:relative;touch-action:pan-y;user-select:none}
canvas{width:100%;display:block}
button{position:absolute;top:11%;height:73%;background:none;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
button:focus-visible{outline:2px solid #cc4100;outline-offset:-5px}
footer{font-size:.85em}footer span{max-width:55%}
@media(max-width:580px) and (max-aspect-ratio:4/5){header,footer{padding-block:min(8vw,4svh)}main{width:min(100%,68svh)}}
</style></head><body>
<header><h1>Play the name.</h1><span>Y O I N K</span></header>
<main aria-label="Five playable letters">
<canvas width="2360" height="1062" aria-hidden="true"></canvas>
${[...'YOINK'].map((c) => '<button aria-label="Play ' + c + '" aria-keyshortcuts="' + c + '"></button>').join('')}
</main>
<footer><span>One note, one spring and one color grade.</span><a href="https://cruecialcode.github.io/yoink-skills/">Make yours ↗</a></footer>
<script type="text/plain" id="license">${license}</script>
<script type="module">
${code.join('\n')}
const settings=JSON.parse(atob('${btoa(JSON.stringify(options))}'));
const mark=await letters(document.querySelector('main'),${JSON.stringify(images)},{color,at,play,keyboard});
mark.set(settings);
</script></body></html>`;
  download(new Blob([html], { type: 'text/html' }), 'play-yoink.html');
}

export async function signature(options) {
  const host = document.querySelector('.letters');
  const save = document.getElementById('save-mark'),
    note = document.getElementById('signed');
  const [mark, spring, pair] = await Promise.all([
    letters(host, assets, { color, at, play, keyboard }),
    exampleSpring(),
    referencePair()
  ]);
  options.spring ??= spring.fit.spring;
  options.channels ??= pair.channels;
  const paint = () => {
    if (!options.tone) return;
    mark.set(options);
    host.classList.replace('loading', 'ready');
    if (save.ariaBusy !== 'true') save.disabled = false;
  };
  paint();
  onSave([save], async () => {
    await share({ ...options });
    note.textContent = 'Open play-yoink.html in a browser. It works offline.';
  });
  return paint;
}
