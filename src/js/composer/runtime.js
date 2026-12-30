import { lookup } from "./catalog";
import { compile } from "./core/compile";
import { upgrade } from "./core/legacy";

export function generateFlowsCode(flows, debug) {
  return compile(upgrade(flows, lookup), debug, true);
}
