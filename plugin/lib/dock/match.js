function matchesWindow({ app, title, class: classes }, info) {
  const names = [info.app, info.instance].filter(Boolean).map(name => name.toLowerCase());
  if (!app?.some(name => names.includes(name.toLowerCase()))) return false;
  if (classes?.length && !classes.includes(info.class)) return false;
  if (!title) return true;
  if (!info.title) return false;
  try {
    const parts = title.match(/^\/(.*)\/([a-z]*)$/i);
    return !!parts && new RegExp(parts[1], parts[2]).test(info.title);
  } catch {
    return false;
  }
}

function matchedItems(state, info) {
  if (!info || !state.matchApps) return [];
  const pinned = new Set(state.items.map(item => item.code));
  return state.candidates
    .filter(({ code, rules }) => !pinned.has(code) && rules.some(rule => matchesWindow(rule, info)))
    .map(({ code, name, icon }) => ({ code, name, icon, dynamic: true }));
}

module.exports = { matchedItems };
