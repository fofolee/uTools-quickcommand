import { computed, ref } from "vue";
import { utoolsFull } from "./utools";

const goodsId = "3LHZ9WdXnUnBSgGRzr2c7bDOyGJBzUyD";

export function useMembership() {
  const user = ref(null);
  const plugin = ref(false);
  const status = ref("loading");
  const host = computed(() => user.value?.type === "member");
  const active = computed(() => host.value || plugin.value);
  const label = computed(() => {
    if (host.value) return plugin.value ? "双会员" : "uTools 会员";
    if (plugin.value) return "插件会员";
    if (status.value === "loading") return "正在查询权益";
    return status.value === "error" ? "权益待确认" : "普通用户";
  });
  let request = 0;
  let lastCheck = 0;
  function refresh(force = false) {
    let next;
    try {
      next = utoolsFull.getUser?.() || null;
    } catch {
      status.value = "error";
      return;
    }
    const changed =
      user.value?.nickname !== next?.nickname ||
      user.value?.type !== next?.type;
    user.value = next;
    if (changed) plugin.value = false;
    if (!force && !changed && Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    const id = ++request;
    status.value = "loading";
    Promise.resolve()
      .then(() => utoolsFull.fetchUserPayments?.())
      .then((payments) => {
        if (id !== request) return;
        if (!Array.isArray(payments)) {
          status.value = "error";
          return;
        }
        plugin.value = payments.some((p) => p.goods_id === goodsId);
        status.value = "ready";
      })
      .catch(() => {
        if (id === request) status.value = "error";
      });
  }
  function purchase() {
    if (active.value || status.value !== "ready") return;
    if (!utoolsFull.openPayment) {
      status.value = "error";
      return;
    }
    utoolsFull.openPayment({ goodsId }, () => {
      request++;
      plugin.value = true;
    });
  }
  return { user, status, active, label, refresh, purchase };
}
