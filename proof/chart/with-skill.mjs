// Keep the input decimals exact until the final interval is converted to a Number.
function fraction(value) {
  const [mantissa, exponent] = value.toExponential().split('e')
  const digits = mantissa.replace('.', '')
  const power = Number(exponent) - digits.length + 1
  const coefficient = BigInt(digits)
  return power < 0
    ? [coefficient, 10n ** BigInt(-power)]
    : [coefficient * 10n ** BigInt(power), 1n]
}

export function step(span, axisWidth, labelWidth) {
  const [width, widthDen] = fraction(axisWidth)
  const [label, labelDen] = fraction(labelWidth)
  const slots = (width * labelDen) / (widthDen * (label + 12n * labelDen))

  let [numerator, denominator] = fraction(span)
  denominator *= slots < 2n ? 2n : slots

  // Express the ideal interval as a ratio in [1, 10) times a power of ten.
  let power = 0
  while (numerator < denominator) {
    numerator *= 10n
    power--
  }
  while (numerator >= 10n * denominator) {
    denominator *= 10n
    power++
  }

  for (const [lower, upper] of [[1n, 2n], [2n, 5n], [5n, 10n]]) {
    if (numerator < upper * denominator) {
      const belowMean = numerator * numerator < lower * upper * denominator * denominator
      return Number(`${belowMean ? lower : upper}e${power}`)
    }
  }
}
