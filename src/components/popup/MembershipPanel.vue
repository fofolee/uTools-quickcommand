<template>
  <q-card class="membership" :class="{ owned: membership.active }">
    <header>
      <q-btn
        flat
        round
        dense
        icon="close"
        aria-label="关闭会员权益"
        v-close-popup
      />
      <div class="prism" aria-hidden="true">
        <i /><i /><i /><img src="logo/quickcommand.png" alt="" /> <b>✦</b
        ><b>✦</b>
      </div>
      <div class="brand">
        <q-icon
          :name="membership.active ? 'verified' : 'workspace_premium'"
          size="16px"
        />
        {{
          membership.active
            ? membership.label + " · 权益已生效"
            : "快捷命令会员"
        }}
      </div>
      <h2>
        {{
          membership.active
            ? "你的会员权益已解锁"
            : "让快捷命令更合你的习惯"
        }}
      </h2>
      <p>
        {{
          membership.active
            ? "把常用命令固定到桌面，再为工作台挑选喜欢的主题。"
            : "在桌面一键运行常用命令，自定义主题、卡片与布局。"
        }}
      </p>
    </header>
    <div class="content">
      <table>
        <thead>
          <tr>
            <th>功能对比</th>
            <th>普通用户</th>
            <th><q-icon name="workspace_premium" /> 会员</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="[icon, title, free, premium] in rows" :key="title">
            <th scope="row"><q-icon :name="icon" size="16px" />{{ title }}</th>
            <td>{{ free }}</td>
            <td><q-icon name="check" size="15px" />{{ premium }}</td>
          </tr>
        </tbody>
      </table>
      <div class="note">
        亚克力需 uTools 8+ 与支持的系统，其他环境使用面板模糊。
        <button @click="showHelp">功能介绍 ↗</button>
      </div>
      <footer>
        <template v-if="membership.active">
          <div>
            <strong>{{ membership.user?.nickname || "会员" }}</strong
            ><small>已享有全部会员权益，无需重复购买</small>
          </div>
          <q-btn flat label="设置悬浮栏" @click="$emit('dock')" />
          <q-btn
            unelevated
            label="去设置外观"
            icon-right="arrow_forward"
            @click="$emit('appearance')"
          />
        </template>
        <template v-else-if="membership.status === 'ready'">
          <div>
            <strong>¥12</strong> 一次性付费<small
              >uTools 会员已包含以上权益</small
            >
          </div>
          <q-btn flat label="先试主题" @click="$emit('appearance')" />
          <q-btn unelevated label="开通插件会员" @click="membership.purchase" />
        </template>
        <template v-else>
          <div>
            {{
              membership.status === "loading"
                ? "正在确认会员权益…"
                : "暂时无法确认会员权益"
            }}
          </div>
          <q-btn
            v-if="membership.status === 'error'"
            flat
            label="重新查询"
            @click="membership.refresh(true)"
          />
        </template>
      </footer>
    </div>
  </q-card>
</template>
<script>
import { trialMinutes } from "../../../plugin/lib/dock/settings";

const rows = [
  ["terminal", "命令创建与运行", "完整使用", "完整使用"],
  ["picture_in_picture_alt", "桌面悬浮栏", `每次试用 ${trialMinutes} 分钟`, "不限时使用，可随插件启动"],
  ["palette", "主题工作室", "免费预览", "应用与保存"],
  ["dashboard_customize", "命令卡片", "经典样式与三种视图", "自定义样式与显示信息"],
  ["wallpaper", "主色与壁纸", "默认外观", "自定义明暗壁纸与主色"],
  ["blur_on", "玻璃效果", "标准背景", "亚克力与面板模糊"],
  ["label_outline", "标签栏", "标准布局", "标准或紧凑布局"],
];
export default {
  emits: ["appearance", "dock"],
  methods: {
    showHelp() {
      window.showUb.help("#W8cuz");
    },
  },
  computed: {
    membership() {
      return this.$root.membership;
    },
  },
  data: () => ({ rows }),
};
</script>
<style scoped>
.membership {
  --tone: #6745ce;
  --ink: #25243a;
  --muted: #6c6a7d;
  --surface: #fff;
  --glow: #7853f4;
  --glint: #9eeaff;
  --line: color-mix(in srgb, var(--ink) 8%, transparent);
  --wash: color-mix(in srgb, var(--tone) 8%, var(--surface));
  width: 614px;
  border-radius: 20px;
  background: var(--surface);
  color: var(--ink);
  font-size: 13px;
}
.membership.owned {
  --tone: #007b67;
  --glow: #008979;
  --glint: #a4ffdd;
}
.body--dark .membership {
  --surface: #20222c;
  --ink: #fafaff;
  --muted: #b0b3c7;
  --tone: #bcaaff;
}
.body--dark .membership.owned {
  --tone: #6ce4cb;
}
header {
  padding: 18px 24px 20px;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  color: white;
  background: radial-gradient(
      ellipse at 85% 130%,
      var(--glint),
      transparent 35%
    ),
    radial-gradient(ellipse at 76% 75%, var(--glow), transparent 62%),
    linear-gradient(116deg, #15172f, #232641);
}
header .q-btn {
  position: absolute;
  right: 10px;
  top: 10px;
  font-size: 12px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--glint);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 1px;
}
h2 {
  margin: 8px 0 4px;
  font-size: 23px;
  font-weight: 650;
  line-height: 1.4;
}
p {
  font-size: 12px;
  color: #e6e4ff;
  margin: 0;
}
.prism {
  position: absolute;
  right: 98px;
  top: 44%;
  z-index: -1;
}
.prism i {
  position: absolute;
  width: 115px;
  height: 115px;
  border-radius: 24px;
  transform: translate(-50%, -50%) rotate(-12deg) scaleY(0.58) rotate(45deg);
  background: linear-gradient(135deg, #ffffff75, #ffffff0f 45%, var(--glint));
  border: 2px solid #ffffff96;
  box-shadow: inset -5px -5px 12px #ffffff30, 0 10px 20px #0e164560;
}
.prism i:first-child {
  top: 29px;
  opacity: 0.45;
}
.prism i:nth-child(2) {
  top: 14px;
  opacity: 0.72;
}
.prism img {
  position: absolute;
  width: 64px;
  left: -32px;
  top: -43px;
  transform: rotate(-12deg);
  filter: drop-shadow(0 6px 5px #16155366);
}
.prism b {
  position: absolute;
  left: -97px;
  top: -20px;
  color: var(--glint);
  font-size: 20px;
}
.prism b:last-child {
  left: 72px;
  top: 23px;
  color: white;
  font-size: 13px;
}
.content {
  padding: 12px 22px 16px;
}
table {
  width: 100%;
  border-spacing: 0;
  table-layout: fixed;
  font-size: 12px;
}
th,
td {
  padding: 6px;
  font-weight: 500;
  text-align: center;
}
th:first-child {
  width: 35%;
  text-align: left;
}
th:last-child {
  width: 38%;
}
th .q-icon,
td .q-icon {
  margin-right: 6px;
}
th:first-child .q-icon {
  color: var(--muted);
}
tbody th,
td:not(:last-child) {
  border-top: 1px solid var(--line);
}
td:nth-child(2),
thead {
  color: var(--muted);
}
tr > :last-child {
  background: var(--wash);
  color: var(--tone);
  font-weight: 600;
}
thead th:last-child {
  background: color-mix(in srgb, var(--tone) 16%, var(--surface));
  border-radius: 12px 12px 0 0;
}
tr:last-child td:last-child {
  border-radius: 0 0 12px 12px;
}
.note,
small {
  display: block;
  color: var(--muted);
  font-size: 11px;
}
.note {
  margin: 10px 0 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.note button {
  border: none;
  cursor: pointer;
  padding: 0;
  background: transparent;
  color: var(--tone);
  font: inherit;
  white-space: nowrap;
}
footer {
  border-top: 1px solid var(--line);
  padding-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
footer div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
footer strong {
  font-size: 20px;
  margin-right: 4px;
}
.owned footer strong {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
footer .q-btn {
  border-radius: 10px;
  font-size: 13px;
  padding: 9px 15px;
}
footer .q-btn:last-child {
  background: var(--tone);
  color: var(--surface);
  font-weight: 600;
}
@media (max-width: 590px) {
  .prism {
    display: none;
  }
  .content {
    padding: 10px;
  }
  footer .q-btn {
    padding: 6px;
  }
}
</style>
