const WIDGET_DEFAULTS = Object.freeze({
  width: 320,
  height: 220,
  alwaysOnTop: false,
  transparent: false,
});

const WIDGET_BOUNDS = Object.freeze({
  minWidth: 120,
  maxWidth: 2400,
  minHeight: 80,
  maxHeight: 1600,
});

const WIDGET_KEYS = Object.freeze(Object.keys(WIDGET_DEFAULTS));

const isPlainObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);

function isWidgetCommand(command) {
  return isPlainObject(command?.widget);
}

function createDefaultWidget(overrides = {}) {
  return { ...WIDGET_DEFAULTS, ...(isPlainObject(overrides) ? overrides : {}) };
}

function assertDimension(value, key, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`桌面组件 ${key} 必须是 ${min}～${max} 的整数`);
  }
  return value;
}

function normalizeWidget(widget) {
  const source = widget === true ? {} : widget;
  if (!isPlainObject(source)) {
    throw new Error("桌面组件配置必须是对象");
  }
  const unknownKey = Object.keys(source).find((key) => !WIDGET_KEYS.includes(key));
  if (unknownKey) {
    throw new Error(`不支持的桌面组件属性：${unknownKey}`);
  }
  const result = createDefaultWidget();
  if (source.width !== undefined) {
    result.width = assertDimension(
      source.width,
      "width",
      WIDGET_BOUNDS.minWidth,
      WIDGET_BOUNDS.maxWidth
    );
  }
  if (source.height !== undefined) {
    result.height = assertDimension(
      source.height,
      "height",
      WIDGET_BOUNDS.minHeight,
      WIDGET_BOUNDS.maxHeight
    );
  }
  if (source.alwaysOnTop !== undefined) {
    if (typeof source.alwaysOnTop !== "boolean") {
      throw new Error("桌面组件 alwaysOnTop 必须是布尔值");
    }
    result.alwaysOnTop = source.alwaysOnTop;
  }
  if (source.transparent !== undefined) {
    if (typeof source.transparent !== "boolean") {
      throw new Error("桌面组件 transparent 必须是布尔值");
    }
    result.transparent = source.transparent;
  }
  return result;
}

module.exports = {
  WIDGET_DEFAULTS,
  WIDGET_BOUNDS,
  WIDGET_KEYS,
  isWidgetCommand,
  createDefaultWidget,
  normalizeWidget,
};
