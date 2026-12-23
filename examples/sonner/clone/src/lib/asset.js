// Every icon, font, image, sound and video is a slot in assets/slots.json. asset(id) returns our
// own file when the slot has one, else the reference file, else throws naming the slot.
// assets/ is Vite's public folder (vite.config.js), so slot paths are served from the root.
import data from '../../assets/slots.json';

const BASE = '/';
const slots = new Map((data.slots || []).map((s) => [s.id, s]));

export function asset(id) {
  const slot = slots.get(id);
  if (!slot) throw new Error(`asset("${id}"): no such slot in assets/slots.json`);
  if (slot.ours) return BASE + slot.ours;
  if (slot.reference) return BASE + slot.reference;
  throw new Error(`asset("${id}"): the slot has neither "ours" nor "reference"; add a file under assets/ and name it in slots.json`);
}
