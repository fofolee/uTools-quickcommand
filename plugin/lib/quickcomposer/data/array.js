const { field, matches, project } = require("./fields");
function setOperation(a, b, field, operation) {
  const key = (item) => (field === undefined ? item : item?.[field]);
  const right = new Set(b.map(key));
  const seen = new Set();
  const source = operation === "union" ? a.concat(b) : a;
  return source.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return (
      operation === "union" || right.has(k) === (operation === "intersect")
    );
  });
}

const array = {
  at(items, index = 0) {
    if (!Array.isArray(items)) return undefined;
    if (!Number.isInteger(index)) throw Error("位置必须为整数");
    return items.at(index);
  },
  // A tree can start at a single node, a list or a dictionary of roots.
  tree(roots, children = "children", leavesOnly = true, parentField = "") {
    if (!children) throw Error("请填写子列表字段");
    const list = Array.isArray(roots)
      ? roots
      : roots && typeof roots === "object"
      ? field(roots, children) !== undefined
        ? [roots]
        : Object.values(roots)
      : [];
    const stack = list.map((item) => ({ item })).reverse(),
      out = [],
      seen = new Set();
    while (stack.length) {
      const { item, parent } = stack.pop();
      if (!item || typeof item !== "object" || seen.has(item)) continue;
      seen.add(item);
      const next = field(item, children);
      if (!Array.isArray(next) || !leavesOnly)
        out.push(
          parentField ? { ...item, parent: field(parent, parentField) } : item
        );
      if (Array.isArray(next))
        for (let i = next.length - 1; i >= 0; i--)
          stack.push({ item: next[i], parent: item });
    }
    return out;
  },
  group(items, field) {
    const groups = Object.create(null);
    for (const item of items) (groups[item[field]] ??= []).push(item);
    return { ...groups };
  },
  aggregate(items, operation, field) {
    if (operation === "count") return items.length;
    if (!["sum", "avg", "min", "max"].includes(operation))
      throw Error("不支持的聚合操作");
    if (!items.length) return 0;
    const numbers = items.map((item) =>
      Number(field === undefined ? item : item[field])
    );
    if (!numbers.every(Number.isFinite)) throw Error("聚合字段需要有效数字");
    if (operation === "min") return numbers.reduce((a, b) => Math.min(a, b));
    if (operation === "max") return numbers.reduce((a, b) => Math.max(a, b));
    const sum = numbers.reduce((a, b) => a + b, 0);
    return operation === "avg" ? sum / numbers.length : sum;
  },
  diff: (a, b, field) => setOperation(a, b, field, "diff"),
  intersect: (a, b, field) => setOperation(a, b, field, "intersect"),
  union: (a, b, field) => setOperation(a, b, field, "union"),
  chunk(items, size) {
    if (!Number.isSafeInteger(size) || size <= 0)
      throw Error("分块大小必须为正整数");
    const result = [];
    for (let i = 0; i < items.length; i += size)
      result.push(items.slice(i, i + size));
    return result;
  },
  // 安全的条件解析器
  _parseCondition: function (item, condition) {
    if (condition && typeof condition === "object")
      return matches(item, condition);
    // 支持的操作符
    const operators = {
      "===": (a, b) => a === b,
      "!==": (a, b) => a !== b,
      ">=": (a, b) => a >= b,
      "<=": (a, b) => a <= b,
      ">": (a, b) => a > b,
      "<": (a, b) => a < b,
      "&&": (a, b) => a && b,
      "||": (a, b) => a || b,
      includes: (a, b) => String(a).includes(b),
      startsWith: (a, b) => String(a).startsWith(b),
      endsWith: (a, b) => String(a).endsWith(b),
    };

    try {
      // 简单属性访问
      if (/^[a-zA-Z0-9_]+$/.test(condition)) {
        return item[condition];
      }

      // 解析复杂条件
      for (const [op, func] of Object.entries(operators)) {
        if (condition.includes(op)) {
          const [left, right] = condition.split(op).map((s) => s.trim());
          const leftValue = left.includes(".")
            ? left.split(".").reduce((obj, key) => obj[key], item)
            : /^[a-zA-Z0-9_]+$/.test(left)
            ? item[left]
            : this._parseValue(left);
          const rightValue =
            /^(?:-?\d+(?:\.\d+)?|true|false|null|undefined|".*"|'.*')$/.test(
              right
            )
              ? this._parseValue(right)
              : right.includes(".")
              ? right.split(".").reduce((obj, key) => obj[key], item)
              : /^[a-zA-Z0-9_]+$/.test(right)
              ? item[right]
              : this._parseValue(right);
          return func(leftValue, rightValue);
        }
      }
      return false;
    } catch (error) {
      return false;
    }
  },

  // 解析值
  _parseValue: function (value) {
    if (value === "true") return true;
    if (value === "false") return false;
    if (value === "null") return null;
    if (value === "undefined") return undefined;
    if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
    if (value.startsWith('"') && value.endsWith('"')) return value.slice(1, -1);
    if (!isNaN(value)) return Number(value);
    return value;
  },

  // 数组过滤
  filter: function (array, condition) {
    if (!Array.isArray(array)) return [];
    return array.filter((item) => this._parseCondition(item, condition));
  },

  // 查找元素
  find: function (array, condition) {
    if (!Array.isArray(array)) return null;
    return array.find((item) => this._parseCondition(item, condition));
  },

  // 数组映射
  map: function (array, transform) {
    if (!Array.isArray(array)) return [];
    if (Array.isArray(transform))
      return array.map((item) => project(item, transform));
    return array.map((item) => {
      if (/^[a-zA-Z0-9_.]+$/.test(transform)) {
        return transform.split(".").reduce((obj, key) => obj?.[key], item);
      }
      return item;
    });
  },

  // 数组排序
  sort: function (array, order = "asc", key) {
    if (!Array.isArray(array)) return [];
    if (order === "shuffle") return this.shuffle(array);
    const get = (item) => {
      if (!key) return item;
      if (Object.prototype.hasOwnProperty.call(item ?? {}, key))
        return item[key];
      if (typeof key === "string" && (key.includes(".") || key.includes("[")))
        return field(item, key);
    };
    return [...array].sort((a, b) => {
      const valueA = get(a),
        valueB = get(b);

      if (typeof valueA === "string" && typeof valueB === "string") {
        return order === "asc"
          ? valueA.localeCompare(valueB)
          : valueB.localeCompare(valueA);
      }

      return order === "asc" ? valueA - valueB : valueB - valueA;
    });
  },

  // 数组去重
  unique: function (array) {
    if (!Array.isArray(array)) return [];
    return [...new Set(array)];
  },

  // 数组切片
  slice: function (array, start, end) {
    if (!Array.isArray(array)) return [];
    return array.slice(start, end);
  },

  // 数组扁平化
  flatten: function (array, depth = 1) {
    if (!Array.isArray(array)) return [];
    return array.flat(depth);
  },

  // 数组随机排序
  shuffle: function (array) {
    if (!Array.isArray(array)) return [];
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  },

  // 数组添加元素
  push: function (array, element, index) {
    if (!Array.isArray(array)) return [];
    if (index === undefined) {
      array.push(element);
    } else {
      if (typeof index !== "number" || index < 0 || index > array.length) {
        throw new Error("位置参数错误");
      }
      array.splice(index, 0, element);
    }
    return array;
  },

  // 数组删除元素
  splice: function (array, start, deleteCount) {
    if (!Array.isArray(array)) return [];
    array.splice(start, deleteCount);
    return array;
  },

  // 数组连接
  join: function (array, separator) {
    if (!Array.isArray(array)) return "";
    return array.join(separator);
  },

  // 数组设置元素
  set: function (array, index, value) {
    if (!Array.isArray(array)) return [];
    array[index] = value;
    return array;
  },

  // 获取数组长度
  length: function (array) {
    if (!Array.isArray(array)) return 0;
    return array.length;
  },
};

module.exports = array;
