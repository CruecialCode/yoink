import { embed, saveSkill, textFile } from '../transfer.mjs';

const file = (name) => new URL(name, import.meta.url);
export function instructions({ priorities, examples, test, recheck }) {
  const [first, second, third] = priorities;
  const firstResult =
    test.hit === false
      ? 'The first prediction missed on Coil. The two lower priorities together beat the first.'
      : test.hit === null
        ? 'The listener declined to pick a winner on Coil.'
        : 'On Coil the first priority won against the other two together. This is one subject.';
  const next =
    !recheck || recheck.choice === null
      ? 'Show both alternatives when all three cues compete.'
      : test.choice === null
        ? 'The listener chose one version of Halo. Ask again on a fresh subject.'
        : recheck.hit
          ? 'On Halo the corrected prediction held. In this three-way conflict, favor ' +
            second +
            ' and ' +
            third +
            ' together over ' +
            first +
            '. Check the next subject separately.'
          : 'The listener chose differently on Halo. The same three cues are insufficient. Ask what changes for this subject before deciding.';
  const replay = test.replay || recheck?.replay;
  return `---
name: yoink-sleeve
description: Design the next record sleeve for this listener, using their side-by-side cover choices. Use for new artwork, alternate crops and album typography.
---

# Make another cover

Open cover.html for an editable example. It works offline. Set the title and choose a local image. Keep the original untouched. Save a PNG and check the square at thumbnail size before delivering it.

## What to try first

The listener made ${examples.length} comparisons. Start with ${first}, ${second} and ${third}. If the format forces a compromise, give up ${third} first. Keep the album name legible. With different artwork, show the two real alternatives when the framing changes which part of the subject survives.

## Where to ask

${firstResult} ${next}${replay ? ' This was a replay after a reveal. Get a fresh decision before treating the result as evidence.' : ''}

This only covers type size, paper and crop. No evidence here about a preferred artist, genre, illustration style or another listener. For a new brief, predict one real trade before asking, save the answer separately and narrow the rule if it fails.

## Inspect the choices

Run \`node scripts/prefer.mjs decisions.json\` with Node 22 or later. For the same trade on a new cover, use \`afterTests.prediction\`. A null result means the choices conflict. With zero votes, treat it as an untested guess.

\`expected\` records the guess before Coil. \`nextPrediction\` records the guess after Coil. Keep both as history. In decisions.json each example puts the winner first. Each digit selects entry zero or one of its cue.
`;
}

export async function sleeveFiles(session, artURL) {
  const [image, font, license, renderer] = await Promise.all([
    artURL.startsWith('data:image/') ? artURL : embed(artURL, 'image/webp'),
    embed(file('../dm-sans.woff2'), 'font/woff2'),
    textFile(file('../OFL-DM-Sans.txt')),
    embed(file('cover.mjs'), 'text/javascript')
  ]);
  const start = (session.recheck ?? session.test).choice ?? session.rule.prefer;
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Yoink · Record sleeve</title>
<style>
@font-face{font-family:"DM Sans";font-weight:100 900;src:url("${font}") format("woff2")}
*{box-sizing:border-box}
body{margin:0;background:#251a13;color:#fbf4eb;font:480 16px/1.45 "DM Sans",Arial,sans-serif}
main{min-height:100svh;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:min(8vw,82px);padding:6vw}
canvas{width:min(84vw,72svh,780px);height:auto;box-shadow:2px 17px 42px #0006,0 3px 12px #0007}
section{width:min(87vw,335px)}
h1{font-size:3.4em;letter-spacing:-.07em;line-height:.96;margin:0 0 .52em}
input,button{color:inherit;font:inherit}
button,input[type=text]{border:1px solid #eddcc859;padding:.72em 1em;background:none;border-radius:.72em}
button{cursor:pointer}
label,input{display:block}
input{margin:.42em 0 1.4em}
input[type=file]{max-width:100%}
input[type=text]{width:100%}
fieldset{padding:0;border:none;display:flex;gap:.42em;margin:.55em 0}
fieldset button{flex:1;font-size:.91em}
[aria-pressed=true]{background:#f9ead9;color:#120f0c}
#download{background:#ffb453;color:#1b1008;width:100%;border-radius:30px;margin:1em 0}
small{display:block;color:#d6c6b9}
</style>
<main>
<canvas width="2400" height="2400" aria-label="Album cover"></canvas>
<section>
<h1>Press a copy.</h1>
<label>Title<input type="text" id="name" maxlength="30" value="${session.recheck ? 'Halo' : 'Coil'}"></label>
<label>Artwork<input type="file" id="photo" accept="image/jpeg,image/webp,image/png"></label>
${session.cues.map((pair, i) => '<fieldset aria-label="' + ['Type', 'Paper', 'Artwork'][i] + '">' + pair.map((word) => '<button>' + word + '</button>').join('') + '</fieldset>').join('')}
<button id="download" disabled>Save PNG</button>
<small id="message" role="status">Your artwork stays in this browser. The square is 2400 × 2400 pixels.</small>
</section>
</main>
<script type="module">
import {printCover} from "${renderer}";
const canvas=document.querySelector('canvas');
const field=document.getElementById('name'), picker=document.getElementById('photo'), save=document.getElementById('download');
const bits=[...'${start}'];
const groups=[...document.querySelectorAll('fieldset')];
let art=new Image();
art.src='${image}';
function render(){
  printCover(canvas,art,field.value,${session.recheck ? 5 : 4},bits.join(''));
  groups.forEach((group,i)=>[...group.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===Number(bits[i])))));
}
await Promise.all([art.decode(),document.fonts.load('530 48px "DM Sans"')]);
render();
groups.forEach((group,i)=>[...group.children].forEach((b,j)=>b.onclick=()=>{bits[i]=String(j);render();}));
field.oninput=render;
picker.onchange=async()=>{
  if(!picker.files.length)return;
  const next=new Image();
  next.src=URL.createObjectURL(picker.files[0]);
  picker.disabled=save.disabled=true;
  try{await next.decode();art=next;render();}
  catch{document.getElementById('message').textContent='Use a readable JPEG, PNG or WebP.';}
  finally{picker.disabled=save.disabled=false;URL.revokeObjectURL(next.src);}
};
save.disabled=false;
save.onclick=()=>{
  save.disabled=true;
  canvas.toBlob(blob=>{
    const a=document.createElement('a');
    a.download='sleeve.png';
    a.href=URL.createObjectURL(blob);
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    save.disabled=false;
  });
};
</script>
</html>`;
  return {
    'SKILL.md': instructions(session),
    'decisions.json': JSON.stringify(session, null, 2) + '\n',
    'cover.html': html,
    'OFL-DM-Sans.txt': license
  };
}

export async function saveSleeve(session, artURL) {
  await saveSkill('yoink-sleeve', await sleeveFiles(session, artURL), [
    'yoink-distill/scripts/priority.mjs',
    'yoink-distill/scripts/prefer.mjs'
  ]);
}
