// Every icon, font, image, sound and video is a slot in assets/slots.json. asset(id) returns our
// own file when the slot has one, else the reference file, else throws naming the slot.
const BASE = '/assets/';
let slots = new Map();

export async function loadSlots(url = `${BASE}slots.json`) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`asset slots: ${url} answered ${res.status}`);
  const data = await res.json();
  slots = new Map((data.slots || []).map((s) => [s.id, s]));
  return slots;
}

export function asset(id) {
  const slot = slots.get(id);
  if (!slot) throw new Error(`asset("${id}"): no such slot in assets/slots.json`);
  if (slot.ours) return BASE + slot.ours;
  if (slot.reference) return BASE + slot.reference;
  throw new Error(`asset("${id}"): the slot has neither "ours" nor "reference"; add a file under assets/ and name it in slots.json`);
}
