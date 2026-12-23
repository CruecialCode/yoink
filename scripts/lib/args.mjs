import { YoinkError } from './errors.mjs';

const TYPES = new Set(['boolean', 'string', 'number', 'list']);

// spec: {flags: {name: 'boolean' | 'string' | 'number' | 'list'}, alias?: {o: 'out'}}
// Booleans default to false and lists to []; absent string and number flags stay undefined.
export function parseArgs(argv, spec = {}) {
  const types = spec.flags || {};
  const alias = spec.alias || {};
  for (const [name, type] of Object.entries(types)) {
    if (!TYPES.has(type)) throw new Error(`parseArgs: flag --${name} has unknown type ${type}`);
  }
  const flags = {};
  for (const [name, type] of Object.entries(types)) {
    if (type === 'boolean') flags[name] = false;
    if (type === 'list') flags[name] = [];
  }
  const positionals = [];
  let rest = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);
    if (arg === '--') {
      rest = argv.slice(i + 1).map(String);
      break;
    }
    let name;
    let inline;
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      inline = eq === -1 ? undefined : arg.slice(eq + 1);
    } else if (arg.length > 1 && arg.startsWith('-') && !/^-\d/.test(arg)) {
      const short = arg.slice(1);
      const eq = short.indexOf('=');
      const key = eq === -1 ? short : short.slice(0, eq);
      if (!alias[key]) throw new YoinkError(`unknown flag -${key}`, 2);
      name = alias[key];
      inline = eq === -1 ? undefined : short.slice(eq + 1);
    } else {
      positionals.push(arg);
      continue;
    }
    const type = types[name];
    if (!type) throw new YoinkError(`unknown flag --${name}`, 2);

    if (type === 'boolean') {
      if (inline === undefined || inline === 'true') flags[name] = true;
      else if (inline === 'false') flags[name] = false;
      else throw new YoinkError(`--${name} takes no value (got "${inline}")`, 2);
      continue;
    }
    let value = inline;
    if (value === undefined) {
      const next = argv[i + 1];
      if (next === undefined || String(next).startsWith('--')) {
        throw new YoinkError(`--${name} needs a value`, 2);
      }
      value = String(next);
      i++;
    }
    if (type === 'number') {
      const n = Number(value);
      if (value.trim() === '' || !Number.isFinite(n)) {
        throw new YoinkError(`--${name} needs a number (got "${value}")`, 2);
      }
      flags[name] = n;
    } else if (type === 'list') {
      flags[name].push(value);
    } else {
      flags[name] = value;
    }
  }
  return { flags, positionals, rest };
}
