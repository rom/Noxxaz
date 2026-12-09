// Integration with the arcade launcher (github.com/rom/arcadelauncher).
//
// When the game runs inside the launcher's frame, the launcher's bridge
// script handles "hold Esc to leave" and reports finished rounds. The game
// adds an explicit "Back to arcade" entry to its menus: it posts the same
// "exit" message the bridge sends, so the launcher takes over at once.

export const framed = (() => {
  try { return window.parent !== window; } catch { return true; }
})();

export const inArcade = framed || new URLSearchParams(location.search).has('arcade');

function launcherOrigin() {
  try {
    if (location.ancestorOrigins && location.ancestorOrigins.length) return location.ancestorOrigins[0];
  } catch { /* ignore */ }
  try {
    if (document.referrer) return new URL(document.referrer).origin;
  } catch { /* ignore */ }
  return '*';
}

export function exitToArcade() {
  if (!framed) {
    // opened from the launcher in its own tab: go back if we can
    if (history.length > 1) history.back();
    return;
  }
  try {
    window.parent.postMessage({ source: 'arcade-bridge', type: 'exit', reason: 'menu' }, launcherOrigin());
  } catch { /* launcher gone */ }
}
