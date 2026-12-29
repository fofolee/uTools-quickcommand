import { defineAsyncComponent } from "vue";

const loaders = {
  // 模拟操作组件
  KeyEditor: () => import("src/components/composer/simulate/KeyEditor.vue"),
  ImageSearchEditor: () =>
    import("components/composer/simulate/ImageSearchEditor.vue"),
  KeySequenceEditor: () =>
    import("src/components/composer/simulate/KeySequenceEditor.vue"),

  // 网络组件
  UBrowserEditor: () =>
    import("components/composer/ubrowser/UBrowserEditor.vue"),
  AxiosConfigEditor: () =>
    import("src/components/composer/network/AxiosConfigEditor.vue"),

  // 数据组件
  RegexEditor: () => import("components/composer/data/regex/RegexEditor.vue"),

  ZlibEditor: () => import("src/components/composer/data/ZlibEditor.vue"),

  // 加密组件
  SymmetricCryptoEditor: () =>
    import("src/components/composer/coding/SymmetricCryptoEditor.vue"),
  AsymmetricCryptoEditor: () =>
    import("src/components/composer/coding/AsymmetricCryptoEditor.vue"),

  // 文件组件
  FileOperationEditor: () =>
    import("components/composer/file/FileOperationEditor.vue"),

  // 系统组件
  SystemCommandEditor: () =>
    import("components/composer/system/SystemCommandEditor.vue"),

  // UI组件
  SelectListEditor: () => import("components/composer/ui/SelectListEditor.vue"),

  // 编程组件
  ScriptEditor: () => import("components/composer/script/ScriptEditor.vue"),

  // AI组件
  AskAIEditor: () => import("src/components/composer/ai/AskAIEditor.vue"),
};
export const editors = Object.fromEntries(
  Object.entries(loaders).map(([name, load]) => [
    name,
    defineAsyncComponent(load),
  ])
);

// 复用表单自身的默认值、计算属性和代码生成方法，不挂载 UI 或触发 mounted。
// 新组件依赖 setup、DOM 或异步初始化时，导出 createForm(modelValue)，
// 返回 defaultArgvs 和 generateCode(argvs)，按需提供 describe() 给 AI 查询。
// 生成代码只做转换，不能在这里执行脚本或发起请求。
export async function editorForm(modelValue) {
  const { default: component, createForm } = await loaders[
    modelValue.component
  ]();
  if (createForm) return createForm(modelValue);
  const context = { modelValue, ...modelValue.componentProps };
  Object.assign(context, component.data.call(context));
  for (const [key, fn] of Object.entries(component.methods))
    context[key] = fn.bind(context);
  for (const [key, get] of Object.entries(component.computed || {}))
    Object.defineProperty(context, key, {
      get: typeof get === "function" ? get : get.get,
    });
  return context;
}
