module.exports = (closeMs, usable, scanned) => {
  if (!scanned) return [];

  // Onsets from amber. The shutter wins a tie with either knock.
  const onsets = usable ? [220, 400] : [220];
  return onsets.filter(ms => ms < closeMs);
};
