// Which lab a model comes from. A judge must be from a different family than the model whose work
// it judges, so the two do not share the same blind spots.

const FAMILIES = [
  ['anthropic', /^(claude|anthropic)/],
  ['openai', /^(gpt|o[0-9]|codex|chatgpt|openai)/],
  ['google', /^(gemini|palm|bard|google)/],
  ['xai', /^(grok|xai)/],
  ['meta', /^(llama|meta)/],
  ['mistral', /^(mistral|mixtral|codestral)/],
  ['deepseek', /^deepseek/],
  ['alibaba', /^(qwen|tongyi)/],
];

export function familyOf(model) {
  const name = String(model ?? '').trim().toLowerCase().replace(/^[a-z0-9-]+\//, '');
  if (!name) return null;
  for (const [family, pattern] of FAMILIES) if (pattern.test(name)) return family;
  return null;
}

export const KNOWN_FAMILIES = FAMILIES.map(([family]) => family);

// True only when both are known and differ. An unknown model is never accepted as "different":
// a typo ("claud-opus") or a made-up name must not pass as an independent judge. To use a model
// from a lab that is not listed, add its family above.
export function differentFamily(a, b) {
  const fa = familyOf(a);
  const fb = familyOf(b);
  return Boolean(fa && fb && fa !== fb);
}
