import { lookup } from "./catalog";
import { compile } from "./core/compile";
import { upgrade } from "./core/legacy";

export function generateFlowsCode(flows) {
  return compile(upgrade(flows, lookup));
}
