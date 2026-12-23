module.exports = (closeMs, usable, scanned) => {
  if (!scanned || closeMs <= 220) return []
  return usable && closeMs > 400 ? [220, 400] : [220]
}
