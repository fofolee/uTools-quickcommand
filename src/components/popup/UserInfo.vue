<template>
  <div class="account">
    <div class="identity row items-center no-wrap">
      <q-avatar size="36px" style="background: var(--q-primary-opacity-10)">
        <q-img v-if="membership.user?.avatar" :src="membership.user?.avatar" />
        <q-icon v-else name="person" size="23px" color="primary" />
      </q-avatar>
      <div class="col q-mx-sm" style="min-width: 0">
        <strong class="block ellipsis">{{
          membership.user?.nickname || "未登录"
        }}</strong>
        <small>{{ membership.label }}</small>
      </div>
      <q-btn
        flat
        dense
        no-caps
        color="primary"
        icon="workspace_premium"
        :label="$root.isVIP ? '会员权益' : '了解会员'"
        @click="showPayPage = true"
      />
    </div>
    <div class="metrics">
      <div>
        <strong>{{ allQuickCommandsLength }}</strong
        >全部命令
      </div>
      <div>
        <strong>{{ allFeaturesLength }}</strong
        >已启用
      </div>
      <div>
        <strong>Lv. {{ userInfo.level }}</strong
        >使用等级
      </div>
    </div>
    <q-linear-progress
      rounded
      :value="userInfo.process"
      size="3px"
      color="primary"
    >
      <q-tooltip>使用经验 {{ userInfo.exp }} EXP</q-tooltip>
    </q-linear-progress>
    <q-dialog
      v-model="showPayPage"
      transition-show="fade"
      transition-hide="fade"
      :transition-duration="150"
    >
      <MembershipPanel
        @dock="
          showPayPage = false;
          $emit('dock');
        "
        @appearance="
          showPayPage = false;
          $emit('appearance');
        "
      />
    </q-dialog>
  </div>
</template>

<script>
import levelDetail from "js/options/levelDetail.js";
import MembershipPanel from "./MembershipPanel.vue";
import { dbManager } from "js/utools.js";

export default {
  components: { MembershipPanel },
  emits: ["appearance", "dock"],
  computed: {
    membership() {
      return this.$root.membership;
    },
  },
  data() {
    return {
      userInfo: { level: 1, exp: 0, process: 0 },
      levelDetail,
      showPayPage: false,
    };
  },
  props: {
    allFeaturesLength: Number,
    allQuickCommandsLength: Number,
  },
  mounted() {
    this.getUserInfo();
  },
  methods: {
    getUserInfo() {
      this.membership.refresh();
      this.userInfo.exp = Number(dbManager.getDB("cfg_exp")) || 0;
      this.userInfo.level =
        this.levelDetail.filter((x) => this.userInfo.exp > x.minExp).pop()
          ?.lv || 1;
      let currentLevelDetail = this.levelDetail[this.userInfo.level - 1];
      this.userInfo.process = currentLevelDetail.upExp
        ? parseFloat(
            (
              (this.userInfo.exp - currentLevelDetail.minExp) /
              currentLevelDetail.upExp
            ).toFixed(2)
          )
        : 1;
    },
  },
};
</script>

<style scoped>
.account {
  font-size: 13px;
  background: var(--wash);
  border-radius: 12px;
  overflow: hidden;
}
.identity {
  padding: 10px 10px 6px;
}
.identity strong {
  font-size: 14px;
}
.identity small {
  opacity: 0.7;
}
.identity .q-btn {
  font-size: 11px;
}
.metrics {
  display: flex;
  justify-content: space-between;
  margin: 4px 12px 10px;
  font-size: 11px;
}
.metrics strong {
  margin-right: 4px;
  font-size: 13px;
}
</style>
