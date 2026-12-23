import { saveSkill, embed, textFile } from '../transfer.mjs';

export function instrumentFiles(patch, portable) {
  return {
    ...(portable ? { 'instrument.html': portable } : {}),
    'tone.json': JSON.stringify(patch) + '\n',
    'SKILL.md': `---
name: yoink-instrument
description: Play this specific reconstructed instrument or render a new melody with the same attack and decay. Use for chimes, prototypes and musical variations on the supplied tone.
---

# Play the instrument

${portable ? 'Open instrument.html in a browser to play the keys offline and save a melody as a WAV. It carries its own copy of the sound.\n\n' : ''}For programmatic use, run Node 22 or newer offline. All pitches are in semitones relative to the captured strike. Zero plays the reconstruction.

From this folder, choose a new output path and run

    node scripts/render.mjs tone.json first-take.wav 0 -5 -3 4 7 0

The script writes a mono 44.1 kHz WAV and leaves existing files alone. Change the last numbers to compose another phrase. One to 64 pitches, from −36 through +36, spaced 360 ms apart. For different timing, import play and wave from scripts/play.mjs, sum the notes at the desired offsets and leave headroom.

## The decisions to keep

This sound has ${patch.modes.length} fitted resonances over ${patch.duration.toFixed(3)} seconds. The first three available frequencies are ${patch.modes
      .slice(0, 3)
      .map((m) => m.hz.toFixed(2))
      .join(', ')} Hz. The loudest one need not be the perceived pitch.

Change frequency while preserving the time of the strike and the way it fades. Simply speeding up the recording would shorten both. The time points in tone.json carry the cosine and sine gains for each resonance. The original recording is absent.

## Check the result

Render zero twice and compare the WAVs. Play an octave up. The pitch should rise while the clip length stays fixed. Compare the attack and the last audible second with a real instrument if one is available. High resonances above the playback limit drop out. A different physical key may ring in a different proportion. Report that difference before promising a match.

The MIT license covers Yoink's original code. Check permission before sharing a result based on somebody else's recording.
`
  };
}

export async function saveInstrument(patch, format) {
  const page = await portableInstrument(patch, format);
  return saveSkill('yoink-instrument', instrumentFiles(patch, page), [
    'yoink-sound/scripts/play.mjs',
    'yoink-sound/scripts/render.mjs'
  ]);
}

async function portableInstrument(patch, format) {
  const file = (path) => new URL(path, import.meta.url);
  const script = (path) => embed(file(path), 'text/javascript');
  const [glass, light, mark, voice, tone, model, keys] = await Promise.all([
    ...['glass', 'light'].map((name) => embed(file(name + '.' + format), 'image/' + format)),
    embed(file('../yoink.svg'), 'image/svg+xml'),
    script('voice.mjs'),
    script('../../skills/yoink-sound/scripts/play.mjs'),
    script('model.mjs'),
    textFile(file('keys.mjs'))
  ]);
  // Inline the same controls and their one local import. No server on file://.
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Glass · Yoink</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(ellipse at 60% 72%,#42291f,#180e0a 42%,#050404 77%);color:#fff7ed;display:grid;grid-template-rows:auto 1fr auto;min-height:100svh;font:500 clamp(16px,1.36vw,24px) system-ui,sans-serif;letter-spacing:-.035em}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:1em;padding:clamp(12px,3svh,58px) 5vw}
header img{width:6em}header a{color:#f9eade;font-size:.9em;text-underline-offset:.3em}
.keys{display:grid;grid-template-columns:100%;overflow:clip;align-self:center}
main{align-self:center;justify-self:center;width:max(min(110vw,350px),min(100%,116svh));aspect-ratio:16/9;position:relative;touch-action:pan-y;user-select:none}
main>*{position:absolute;inset:0;width:100%;height:100%}
main canvas{mask-image:linear-gradient(90deg,transparent,#000 7%,#000 93%,transparent),linear-gradient(0deg,transparent,#000 16%,#000 84%,transparent);mask-composite:intersect}
button{background:transparent;color:inherit;font:inherit;letter-spacing:inherit;cursor:pointer;outline-offset:4px;border:0;border-radius:4em;min-height:44px}
.glass-key{min-height:0;padding:0;-webkit-tap-highlight-color:transparent;border-radius:0;cursor:inherit}
.glass-key:focus-visible{outline:2px solid #ffb474;background:#170e0a;color:white;border-radius:50%}
.glass-key:focus-visible::after{content:attr(aria-keyshortcuts)}
footer{justify-content:center}section{flex:1;max-width:51em}
#score{width:100%;height:clamp(40px,7svh,92px);display:block}
p{margin:.6em 0 0;color:#e9dace;font-size:.88em}
#save{padding:.8em 1.5em;color:#180903;background:#ff762d;font-weight:650}
button:disabled{opacity:.5;cursor:default}
@media(max-width:700px){footer{flex-wrap:wrap;gap:.75em 2em;padding-bottom:6svh}section{flex-basis:100%}p{text-align:center;margin:1em auto;max-width:24em}header{padding-top:5svh}}
@media(max-height:465px){body{grid-template-rows:1fr auto}header{display:none}main{width:max(min(110vw,350px),min(100%,134svh))}footer{gap:1em;flex-wrap:nowrap;padding-block:7px}footer section{flex:1}p{display:none}button{font-size:14px}}
</style></head><body>
<header><img alt="Yoink" src="${mark}"><a href="https://cruecialcode.github.io/yoink-skills/#sound">Make an instrument ↗</a></header>
<div class="keys"><main aria-label="Glass keys"></main></div>
<footer><section><canvas width="1500" height="132" id="score" aria-hidden="true"></canvas>
<p role="status">Tap, drag or type A S D F G H J K L ; ’ &nbsp;·&nbsp; 64 notes or 1 minute</p></section>
<button id="clear" disabled>Clear</button><button id="save" disabled>Save WAV</button></footer>
<script type="module">
import { keyboard } from "${voice}";
import { play,mix,wave } from "${tone}";
${keys.replace('./model.mjs', model)}
const piano=keyboard(play,${JSON.stringify(patch)});
const host=document.querySelector('main'), text=document.querySelector('p'), tip=text.textContent;
const view=await flatStage(host,'${glass}','${light}');
const save=document.getElementById('save'), clear=document.getElementById('clear');
const ctx=document.getElementById('score').getContext('2d');
const events=[],lit=new Array(11).fill(-Infinity);
let start,hover=-1,raf;
function light(){
  cancelAnimationFrame(raf);
  const t=performance.now();
  const levels=lit.map((time,i)=>Math.max(i===hover?.44:0,!events.length&&i===6?.85:0,Math.exp((time-t)/254)));
  view.render(levels);
  if(lit.some(time=>t-time<1250))raf=requestAnimationFrame(light);
}
function draw(){
  const width=ctx.canvas.width=ctx.canvas.clientWidth*2, height=ctx.canvas.height=ctx.canvas.clientHeight*2;
  const end=Math.max(32000,(events.at(-1)?.offset||0)+6400);
  ctx.fillStyle='#fee2d325';
  for(let i=0;i<6;i++)ctx.fillRect(0,9+(height-18)*i/5,width,2);
  ctx.fillStyle='#ff8a40';
  for(const {offset,key} of events){
    ctx.beginPath();
    ctx.arc(10+(width-20)*offset/end,height-9-key*(height-18)/10,Math.min(8,height/13),0,Math.PI*2);
    ctx.fill();
  }
  const n=events.length;
  save.disabled=clear.disabled=n===0;
  text.textContent=n ? n+' of 64 notes · '+((events.at(-1).offset+events.at(-1).note.length)/32000).toFixed(1)+' s of audio' : tip;
  light();
}
wireKeys(host,{
  hover:i=>{if(hover!==i){hover=i;light()}},
  strike:key=>{
    const now=performance.now();
    if(!events.length)start=now;
    const offset=Math.round((now-start)*32);
    if(events.length===64||offset>60*32000){text.textContent='Take full. Save or clear to start again.';return}
    piano.strike(key);
    lit[key]=now;
    events.push({offset,key,note:piano.note(key)});
    draw();
  }
});
save.onclick=()=>{
  const audio=wave(mix(events),32000);
  const url=URL.createObjectURL(new Blob([audio],{type:'audio/wav'}));
  const link=document.createElement('a');link.href=url;link.download='melody.wav';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
addEventListener('resize',draw);
clear.onclick=()=>{piano.stop();lit.fill(-Infinity);events.length=0;draw()};
draw();
</script></body></html>`;
}
