import { fitSpring } from '../../skills/yoink-motion/scripts/spring.mjs';

let pending;
export function exampleSpring() {
  const read = (name) =>
    fetch(new URL('../../proof/motion/' + name + '.json', import.meta.url)).then((r) => r.json());
  pending ??= read('practice')
    .then(async (practice) => {
      const fit = fitSpring(practice);
      return { data: { practice, transfer: await read('transfer') }, fit };
    })
    .catch((error) => {
      pending = null;
      throw error;
    });
  return pending;
}
