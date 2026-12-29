import { compile } from "./compile.js";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ code: compile(data) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
