<template>
  <div class="account">
    <div class="identity row items-center no-wrap">
      <q-avatar size="48px">
        <q-img v-if="userInfo.avatar" :src="userInfo.avatar" />
        <q-icon v-else name="person" color="primary" />
      </q-avatar>
      <div class="col q-mx-md">
        <strong class="block ellipsis">{{ userInfo.nickname || "未登录" }}</strong>
        <small>{{isDoubleVIP ? "双会员" : isPluginVIP ? "插件会员" : isUtoolsVIP ? "uTools 会员" : "普通用户"}}</small>
      </div>
      <q-btn flat dense no-caps color="primary" icon="workspace_premium" :label="$root.isVIP?'会员权益':'了解会员'" @click="showPayPage=true"/>
    </div>
    <div class="metrics">
      <div><strong>{{allQuickCommandsLength}}</strong>全部命令</div>
      <div><strong>{{allFeaturesLength}}</strong>已启用</div>
      <div><strong>Lv. {{userInfo.level}}</strong>使用等级</div>
    </div>
    <div class="row items-center justify-between q-mb-xs"><span>使用经验</span><span>{{userInfo.exp}} EXP</span></div>
    <q-linear-progress rounded :value="userInfo.process" size="6px" color="primary"/>
    <q-dialog
      v-model="showPayPage"
      transition-show="flip-up"
      transition-hide="flip-down"
    >
      <q-card>
        <q-card-section class="text-h5 text-deep-orange"
          ><q-icon color="deep-orange" name="flash_on"></q-icon>
          {{ isPluginVIP ? "您已是插件会员" : "开通插件会员" }}
        </q-card-section>
        <q-separator inset />
        <q-card-section class="q-gutter-sm">
          <div>「uTools 会员」或「插件会员」均可享受本插件的会员功能</div>
          <div class="text-weight-bolder">
            本插件会员仅需 {{ memberPrice }} 元，一次性付费，uTools 会员享 9
            折优惠
          </div>
          <div>
            会员功能将在保障用户完整的插件功能体验的前提下，提供主题样式类个性化功能
          </div>
          <div class="row items-center">
            <q-icon size="sm" name="color_lens" class="q-mr-sm"></q-icon>
            设置插件的主题色
          </div>
          <div class="row items-center q-mr-lg">
            <q-icon size="sm" name="image" class="q-mr-sm"></q-icon>
            设置背景图片，以及开启毛玻璃效果
          </div>
          <div class="row items-center q-mr-lg">
            <q-icon size="sm" name="label" class="q-mr-sm"></q-icon>
            更为紧凑的标签栏
          </div>
          <div>走过路过不要错过~</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            v-if="!isPluginVIP"
            label="思考3秒！"
            color="positive"
            icon="hourglass_bottom"
            v-close-popup
            @click="thinkOver"
          />
          <q-btn
            label="功能介绍"
            icon="info"
            color="deep-orange"
            @click="showHelp"
          ></q-btn>
          <q-btn
            v-if="!isPluginVIP"
            label="赏了！"
            color="red"
            icon="local_fire_department"
            @click="payForMember"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import levelDetail from "js/options/levelDetail.js";
import { dbManager, utoolsFull } from "js/utools.js";

export default {
  data() {
    return {
      utools: utoolsFull,
      userInfo: {
        exp: 0,
        level: 1,
        process: 0,
        type: "",
        avatar: "",
        nickname: "",
      },
      levelDetail: levelDetail,
      showPayPage: false,
      memberPrice: 12,
      isPluginVIP: false,
      isUtoolsVIP: false,
      isDoubleVIP: false,
      goodsId: "3LHZ9WdXnUnBSgGRzr2c7bDOyGJBzUyD",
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
    async getUserInfo() {
      Object.assign(this.userInfo, this.utools.getUser());
      this.userInfo.exp = Number(dbManager.getDB("cfg_exp")) || 0;
      this.userInfo.level = this.levelDetail
        .filter((x) => this.userInfo.exp > x.minExp)
        .pop()?.lv || 1;
      let currentLevelDetail = this.levelDetail[this.userInfo.level - 1];
      this.userInfo.process = currentLevelDetail.upExp
        ? parseFloat(
            (
              (this.userInfo.exp - currentLevelDetail.minExp) /
              currentLevelDetail.upExp
            ).toFixed(2)
          )
        : 1;
      const ret = await Promise.resolve(this.utools.fetchUserPayments?.()).catch(() => null);
      if (!ret) return;

      this.isPluginVIP = ret.find((x) => x.goods_id === this.goodsId);
      this.isUtoolsVIP = this.userInfo.type === "member";
      this.isDoubleVIP = this.isUtoolsVIP && this.isPluginVIP;
      this.$root.isVIP = this.isUtoolsVIP || this.isPluginVIP;
    },
    thinkOver() {
      let that = this;
      setTimeout(() => {
        that.showPayPage = true;
      }, 3000);
    },
    payForMember() {
      this.utools.openPayment({ goodsId: this.goodsId }, () => {
        this.isPluginVIP = true;
        this.showPayPage = false;
      });
    },
    showHelp() {
      window.showUb.help("#W8cuz");
    },
  },
};
</script>

<style scoped>
.account{font-size:13px}
.identity,.metrics>div{border-radius:14px;background:color-mix(in srgb,currentColor 4%,transparent);padding:16px}
.identity strong{font-size:16px}
.identity small{opacity:.7}
.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0 22px}
.metrics strong{display:block;font-size:21px;margin-bottom:4px}
</style>
