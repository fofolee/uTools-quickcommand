<template>
  <SettingsPanel title="关于和帮助" icon="help_outline">
    <div class="intro row items-center no-wrap">
      <img src="logo.png" width="52" height="52" alt="" />
      <div class="col">
        <strong>{{ pluginInfo.pluginName }}</strong
        ><span>v{{ pluginInfo.version }}</span>
        <p>把重复操作变成一条命令。用 AI、脚本或可视化编排创建自己的工具。</p>
      </div>
    </div>
    <nav>
      <button
        v-for="item in links.plugin"
        :key="item.name"
        @click="item.url ? visit(item.url) : (showMore = true)"
      >
        <q-icon :name="item.icon" size="21px" color="primary" />
        <div class="col">
          {{ item.name }}<small>{{ item.desc }}</small>
        </div>
        <q-icon
          :name="item.url ? 'open_in_new' : 'chevron_right'"
          size="15px"
        />
      </button>
    </nav>
    <div class="credits row items-center">
      致谢
      <button
        v-for="item in links.tech"
        :key="item.name"
        @click="visit(item.url)"
      >
        {{ item.name }}
        <q-tooltip>{{ item.desc }}</q-tooltip>
      </button>
    </div>
    <q-dialog v-model="showMore"><MorePlugins /></q-dialog>
  </SettingsPanel>
</template>
<script>
import SettingsPanel from "../menu/SettingsPanel.vue";
import MorePlugins from "./MorePlugins";

const links = {
  plugin: [
    {
      name: "使用指南",
      icon: "help",
      url: "https://www.yuque.com/fofolee/mwsoos/bg31vl",
      desc: "查阅用法与示例",
    },
    {
      name: "项目源码",
      icon: "code",
      url: "https://github.com/fofolee/uTools-quickcommand",
      desc: "在 GitHub 查看代码",
    },
    {
      name: "社区讨论",
      icon: "forum",
      url: "https://yuanliao.info/d/424-242-242",
      desc: "提问或分享使用心得",
    },
    {
      name: "更多插件",
      icon: "extension",
      desc: "探索作者的其他工具",
    },
  ],
  tech: [
    {
      name: "Vue.js",
      url: "https://v3.cn.vuejs.org/",
      desc: "基于 Vue.js 开发",
    },
    {
      name: "Quasar Framework",
      url: "https://quasar.dev/",
      desc: "基于 Quasar Framework 开发",
    },
    {
      name: "Google Fonts",
      url: "https://fonts.google.com/",
      desc: "文字图标来自 Google Fonts",
    },
    {
      name: "Icons8",
      url: "https://icons8.com/",
      desc: "彩色图标来自 Icons8",
    },
  ],
};

export default {
  components: { MorePlugins, SettingsPanel },
  data() {
    return {
      pluginInfo: window.pluginInfo(),
      links: links,
      showMore: false,
    };
  },
  methods: {
    visit(url) {
      utools.shellOpenExternal(url);
    },
  },
};
</script>

<style scoped>
.intro {
  gap: 15px;
  margin: 2px 0 20px;
}
strong {
  font-size: 18px;
}
span {
  font-size: 11px;
  opacity: 0.75;
  border-radius: 6px;
  background: var(--wash);
  padding: 3px 7px;
  margin-left: 8px;
}
.intro p {
  margin: 4px 0 0;
}
nav {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
button {
  display: flex;
  align-items: center;
  text-align: left;
  color: inherit;
  cursor: pointer;
  border: none;
  font: inherit;
  background: transparent;
}
nav button {
  background: var(--wash);
  gap: 12px;
  padding: 16px 12px;
  border-radius: 12px;
  font-weight: 500;
}
nav button:hover {
  background: var(--q-primary-opacity-10);
}
small {
  display: block;
  font-size: 12px;
  opacity: 0.68;
  font-weight: 400;
  margin-top: 3px;
}
.credits {
  margin-top: 20px;
  gap: 10px;
  font-size: 11px;
  opacity: 0.75;
}
.credits button:hover {
  color: var(--q-primary);
}
</style>
