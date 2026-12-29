import { installWindows } from "./native";

// Keep the browser runtime, Vue lifecycle, sandbox and DOM helpers local.
// New plugin exports are forwarded without an entry in a second API list.
export function installPreload(preload) {
  if (!preload) return;
  if (preload.webNative) installWindows(preload.webNative);
  for (const [key, desc] of Object.entries(
    Object.getOwnPropertyDescriptors(preload)
  )) {
    if (key === "webNative" || key in window) continue;
    Object.defineProperty(window, key, desc);
  }
}
