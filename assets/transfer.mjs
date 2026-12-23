// A few small text files, stored without compression. The bytes never leave this tab.
const encoder = new TextEncoder();
function crc(bytes) {
  let x = 0xffffffff;
  for (const value of bytes) {
    x ^= value;
    for (let bit = 0; bit < 8; bit++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
  }
  return (x ^ 0xffffffff) >>> 0;
}

export function archive(entries) {
  const files = [],
    directory = [];
  let offset = 0,
    size = 0;
  for (const [file, body] of Object.entries(entries)) {
    const name = encoder.encode(file);
    const data = typeof body === 'string' ? encoder.encode(body) : body;
    const row = new Uint8Array(46 + name.length);
    const view = new DataView(row.buffer);
    const u16 = (i, x) => view.setUint16(i, x, true);
    const u32 = (i, x) => view.setUint32(i, x, true);
    u32(0, 0x02014b50);
    u16(4, 20);
    u16(6, 20);
    u16(8, 0x800);
    u16(14, 33);
    u32(16, crc(data));
    u32(20, data.length);
    u32(24, data.length);
    u16(28, name.length);
    u32(42, offset);
    row.set(name, 46);
    directory.push(row);
    size += row.length;
    const header = new Uint8Array(30 + name.length);
    header.set([80, 75, 3, 4]);
    header.set(row.subarray(6, 32), 4);
    header.set(name, 30);
    files.push(header, data);
    offset += header.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length, true);
  end.setUint16(10, directory.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end.buffer], { type: 'application/zip' });
}

export async function textFile(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not read ' + r.url.split('/').pop());
  return r.text();
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function licenseText() {
  const base = new URL('../', import.meta.url);
  const license = await textFile(new URL('LICENSE', base)).catch(() =>
    textFile(new URL('release/LICENSE', base))
  );
  if (!license.includes('MIT License')) throw new Error('License unavailable.');
  return license;
}

// Some downloads have two entry points. Keep both locked for the same request.
export function onSave(buttons, write) {
  let timer;
  function status(label, busy = false) {
    for (const button of buttons) {
      button.disabled = busy;
      button.ariaLabel = label;
      button.ariaBusy = label ? String(busy) : null;
    }
  }
  async function save() {
    clearTimeout(timer);
    status('Saving…', true);
    try {
      await write();
      status(null);
    } catch {
      status('Retry save');
      timer = setTimeout(() => status(null), 5000);
    }
  }
  for (const button of buttons) button.onclick = save;
}

export async function saveSkill(name, entries, modules) {
  const base = new URL('../', import.meta.url);
  const contents = { ...entries, LICENSE: await licenseText() };
  await Promise.all(
    modules.map(async (source) => {
      const code = await textFile(new URL('skills/' + source, base));
      contents['scripts/' + source.split('/').pop()] = code;
    })
  );
  const nested = Object.fromEntries(
    Object.entries(contents).map(([key, content]) => [name + '/' + key, content])
  );
  download(archive(nested), name + '.zip');
}

export async function embed(url, mime) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Unavailable source.');
  const data = await r.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(new Blob([data], { type: mime }));
  });
}
