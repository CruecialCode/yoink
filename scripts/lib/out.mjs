// human: a string or an array of lines. json: any JSON value. With --json, stdout holds that
// one value and nothing else.
export function emit(ctx, human, json) {
  if (ctx && ctx.json) {
    process.stdout.write(JSON.stringify(json === undefined ? null : json, null, 2) + '\n');
    return;
  }
  const text = Array.isArray(human) ? human.join('\n') : human;
  if (text === undefined || text === null || text === '') return;
  process.stdout.write(String(text).replace(/\n?$/, '\n'));
}

// Diagnostics go to stderr so they never corrupt --json output.
export function note(message) {
  process.stderr.write(String(message).replace(/\n?$/, '\n'));
}
