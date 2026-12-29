import { createApp } from "vue";
import * as quasar from "quasar";
import "quasar/dist/quasar.css";
import "@quasar/extras/material-icons/material-icons.css";
import "@quasar/extras/roboto-font/roboto-font.css";
import "css/app.css";
import "css/composer.css";
import "css/markdown.css";
import "css/monaco.css";
import "css/qinput.css";
import App from "src/App.vue";
import createRouter from "src/router";
const {
  Quasar,
  ClosePopup,
  Ripple,
  Notify,
  Dialog,
  TouchSwipe,
  TouchPan,
  Mutation,
  Intersection,
} = quasar;
const components = Object.fromEntries(
  Object.entries(quasar).filter(([name]) => /^Q[A-Z]/.test(name))
);
const router = createRouter();
const app = createApp(App);
app.use(Quasar, {
  components,
  directives: {
    ClosePopup,
    Ripple,
    TouchSwipe,
    TouchPan,
    Mutation,
    Intersection,
  },
  plugins: { Notify, Dialog },
});
// Never dispatch a command supplied by an external navigation.
const initial = ["configuration", "code", "composer", "newcommand"];
router.beforeEach((to, from) => {
  if (!from.matched.length && !initial.includes(to.name))
    return "/configuration";
});
app.use(router);
router.isReady().then(() => {
  const root = app.mount("#q-app");
  if (new URLSearchParams(location.search).has("debug")) {
    document.body.classList.add("qc-web");
    import("./Workbench.vue").then(({ default: Workbench }) => {
      const controls = document.createElement("div");
      document.body.prepend(controls);
      createApp(Workbench, { router, root }).mount(controls);
    });
  }
  window.qcWeb.enter(
    initial.includes(router.currentRoute.value.name)
      ? router.currentRoute.value.name
      : "configuration"
  );
});
