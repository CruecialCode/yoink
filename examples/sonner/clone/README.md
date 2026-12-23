# Layered clone

Re-skin it by editing one file per layer:

- `tokens/tokens.json`: colour, type, radius, space, border, shadow, motion, sound, named by role. `tokens.css` is generated from it.
- `components/`: built only from token variables, one folder per component, every state, a header comment naming its evidence.
- `copy/catalog.json`: every user-facing string by key; code reads them with `t('key')`.
- `assets/slots.json`: every font, image, icon, sound and video; code asks for `asset('id')`. `assets/reference/` holds the source's files and is gitignored (empty until you add them); `assets/ours/` holds ours.
- `behavior/`: flows and data; every backend sits behind `behavior/adapters/`.
- `screens/`: compositions of components, layout only. `seams.md`: where we will diverge and the restraint we keep.
- `Y lint-layers .` keeps the layers honest. The `example.*` strings and the button are the pattern to copy, then delete.
- Seeded from the run named in `yoink.clone.json`.

Run: `npm install`, then `npm run dev` (http://127.0.0.1:4173). `npm run build` writes dist/.
