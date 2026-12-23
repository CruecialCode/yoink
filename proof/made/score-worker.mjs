import { analyze } from '../../skills/yoink-sound/scripts/analyze.mjs';
import { loudestStep, transcriber } from './transcribe.mjs';

self.onmessage = ({ data: { bar, song, rate } }) => {
  const tone = analyze(bar, 32000);
  const notes = transcriber(tone, rate)(song);
  const score = notes?.map((note) => ({
    ...note,
    hidden: note.steps !== loudestStep(tone, rate, song, note.start)
  }));
  self.postMessage({ tone, score });
  self.close();
};
