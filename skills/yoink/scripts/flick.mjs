import { readFileSync } from 'node:fs';

// x is travel in CSS px. Velocity is signed CSS px/s at release.
export function applies({ percent, ms }, { width, x, velocity }) {
  return x * 1000 + velocity * ms >= width * percent * 10;
}

export function fit(observations) {
  if (!Array.isArray(observations) || !observations.length)
    throw new Error('Provide at least one observed release.');
  for (const sample of observations) {
    const { width, x, velocity, open } = sample ?? {};
    if (
      ![width, x, velocity].every(Number.isFinite) ||
      width <= 0 ||
      x < 0 ||
      x > width ||
      typeof open !== 'boolean'
    ) {
      throw new Error(
        'Use {width, x, velocity, open} with positive travel width, x inside it, signed px/s and a boolean outcome.'
      );
    }
  }
  const matches = [];
  for (let percent = 1; percent <= 100; percent++) {
    for (let ms = 0; ms <= 300; ms += 10) {
      const rule = { percent, ms };
      if (observations.every((s) => applies(rule, s) === s.open)) matches.push(rule);
    }
  }
  return matches;
}

// The original control is authored for this experiment. The fitter only sees its answers.
export function reference({ width, x, velocity }) {
  return width / 2 - x <= (velocity * 3) / 25;
}

export function study() {
  const training = JSON.parse(readFileSync(new URL('../references/releases.json', import.meta.url), 'utf8'));
  if (!training.every((sample) => sample.open === reference(sample)))
    throw new Error('Recorded releases disagree with the control.');
  const matches = fit(training);
  if (matches.length !== 1)
    throw new Error('No unique fit. Probe the point where the surviving rules disagree.');
  const [rule] = matches;
  let total = 0,
    misses = 0,
    baselineMisses = 0;
  for (const width of [96, 173, 248, 320]) {
    for (let x = 0; x <= width; x++) {
      for (const velocity of [-900, -450, -120, -15, 0, 15, 120, 450, 900]) {
        const input = { width, x, velocity };
        const actual = reference(input);
        if (applies(rule, input) !== actual) misses++;
        if (x >= width / 2 !== actual) baselineMisses++;
        total++;
      }
    }
  }
  return { rule, training, total, baselineMisses, misses };
}

export function explain({ rule, training, misses, baselineMisses, total }) {
  return [
    'A short pull returns. A short flick opens. What changed?',
    training.length + ' releases narrowed 3,100 possible rules to one.',
    'Project travel ' + rule.ms + ' ms forward. Open at ' + rule.percent + '% of the track.',
    'Distance alone missed ' + baselineMisses + ' of ' + total + ' new releases.',
    'Recovered rule missed ' + misses + ' of ' + total + '.',
    'This controlled example tests the release decision. It leaves the rest of the gesture open.'
  ].join('\n');
}
