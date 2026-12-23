import { learn } from '../../skills/yoink-design/scripts/grade.mjs';
self.onmessage = ({ data }) => {
  try {
    self.postMessage(learn(data[0], data[1]));
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
