export async function session() {
  const params = new URLSearchParams(location.search);
  if (params.has("offline")) return {};
  // Discard credentials from bookmarks created by older versions.
  if (/^#([a-f0-9]{64}(?:[a-f0-9]{32})?)$/.test(location.hash))
    history.replaceState(null, "", location.pathname + location.search);
  sessionStorage.removeItem("qc-token");
  sessionStorage.removeItem("qc-proxy");
  const response = await fetch("/__qc/session", {
    method: "POST",
    headers: { "X-QC-Session": "1" },
  });
  const info = await response.json();
  if (!response.ok || !info.binding)
    throw Error(info.error || "无法验证本机开发会话");
  return info;
}
