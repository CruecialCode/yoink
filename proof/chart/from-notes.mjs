export function step(span, axisWidth, labelWidth) {
  const slots = Math.max(2, Math.floor(axisWidth / (labelWidth + 12)));
  const ideal = span / slots;
  if (ideal <= Number.MIN_VALUE) return Number.MIN_VALUE;

  const exponent = Math.floor(Math.log10(ideal));
  const scaled = ideal / 10 ** exponent;

  // Equal ratios meet at the geometric mean of neighboring steps.
  let factor = 1;
  if (scaled >= Math.sqrt(50)) factor = 10;
  else if (scaled >= Math.sqrt(10)) factor = 5;
  else if (scaled >= Math.SQRT2) factor = 2;

  return Number(`${factor}e${exponent}`);
}
