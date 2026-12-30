import { dbManager } from "js/utools.js";
import specialVars from "js/options/specialVars.js";
import * as monaco from "monaco-editor";
import {
  variableGroups,
  variableMembers,
  variableRanges,
  allowsEdit,
  variableInsertion,
} from "js/editorVariables";

const rangeAt = (model, start, end) =>
  monaco.Range.fromPositions(
    model.getPositionAt(start),
    model.getPositionAt(end)
  );

function insideString(model, pos) {
  // 在已有字符串中插入时复用外层引号。
  const line = model.getLineContent(pos.lineNumber);
  const prefix = line.slice(0, pos.column - 1);
  const tokens = monaco.editor.tokenize(prefix + "x", model.getLanguageId())[0];
  return (
    tokens.at(-1)?.type.includes("string") ||
    (/["'`]/.test(prefix.at(-1) || "") &&
      prefix.at(-1) === line[pos.column - 1])
  );
}

// 补全只服务于当前命令模型，语言切换后仍可使用。
function registerVariables(model, getContext) {
  return monaco.languages.registerCompletionItemProvider("*", {
    triggerCharacters: ["{", ".", "["],
    provideCompletionItems(current, position) {
      if (current !== model) return;
      const line = model.getLineContent(position.lineNumber);
      const index = position.column - 1;
      const members = variableMembers(line, index, getContext());
      if (members) {
        const range = new monaco.Range(
          position.lineNumber,
          members.start + 1,
          position.lineNumber,
          members.end + 1
        );
        return {
          suggestions: members.options.map(
            ([name, description, insertText], i) => ({
              label: { label: name, description },
              kind: monaco.languages.CompletionItemKind.Field,
              sortText: String(i).padStart(2, "0"),
              insertText,
              range,
            })
          ),
        };
      }
      const match = /\{\{[\w:]*$/.exec(line.slice(0, index));
      if (!match) return;
      const from = match.index;
      const closing = /^\}{0,2}/.exec(line.slice(index))[0];
      const range = new monaco.Range(
        position.lineNumber,
        from + 1,
        position.lineNumber,
        position.column + closing.length
      );
      const quoted = insideString(model, range.getStartPosition());
      const suggestions = [];
      function add(label, title, detail, unmatched = false) {
        const { text, start, end } = variableInsertion(label, quoted);
        const editable = start < text.length;
        const name = label.slice(2, -2);
        suggestions.push({
          label: { label: name, description: title },
          detail,
          kind: monaco.languages.CompletionItemKind.Variable,
          filterText: "{{" + name + " " + title,
          sortText:
            (unmatched ? "1" : "0") +
            String(suggestions.length).padStart(4, "0"),
          range,
          insertText: editable
            ? text.slice(0, start) +
              "${1:" +
              text.slice(start, end) +
              "}" +
              text.slice(end)
            : text,
          insertTextRules: editable
            ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : 0,
        });
      }
      for (const { rows } of variableGroups(getContext())) {
        for (const { item, title, note, label, unmatched } of rows) {
          if (item === specialVars.userData) {
            for (const { id } of dbManager.userData.all())
              add("{{usr:" + id + "}}", title, note);
          } else {
            add(
              label,
              unmatched
                ? title + " · " + note
                : item === specialVars.payload
                ? note
                : title,
              note || item.desc,
              unmatched
            );
          }
        }
      }
      return { suggestions };
    },
  });
}

export function enableVariableEditing(editor, getContext) {
  const model = editor.getModel();
  const provider = registerVariables(model, getContext);
  let code, ranges;
  let decorations = [];
  function refresh() {
    code = model.getValue();
    ranges = variableRanges(code);
    const next = [];
    for (const { start, end, field, item } of ranges) {
      const description =
        item === specialVars.payload
          ? getContext().payload || "当前命令没有触发数据"
          : item.desc.replace(/\{\{|\}\}/g, "");
      const hint =
        field === null
          ? ""
          : item.type === "json"
          ? "可在变量名后追加 .属性 或 [索引]"
          : "仅下划线部分可编辑";
      const decorate = (from, to, part) => {
        if (from === to) return;
        next.push({
          range: rangeAt(model, from, to),
          options: {
            inlineClassName: "qc-variable " + part,
            inlineClassNameAffectsLetterSpacing: true,
            hoverMessage: {
              value: [description, hint].filter(Boolean).join("\n\n"),
            },
          },
        });
      };
      // 只折叠分隔符的视觉宽度，模型、剪贴板和历史仍使用原始语法。
      decorate(start, start + 2, "qc-brace qc-prefix");
      decorate(end - 2, end, "qc-brace qc-suffix");
      if (field === null) decorate(start + 2, end - 2, "qc-fixed");
      else {
        decorate(start + 2, field, "qc-fixed");
        decorate(field, end - 2, "qc-field");
      }
    }
    if (next.length || decorations.length)
      decorations = editor.deltaDecorations(decorations, next);
  }
  refresh();
  const changes = model.onDidChangeContent(refresh);

  // Monaco 没有局部只读区。在当前模型写入撤销栈之前统一检查键入、粘贴、
  // 多光标和查找替换，不在内容变化后回滚，也不干涉历史恢复和 setValue。
  let lastNotice = 0;
  const push = model.pushEditOperations;
  const accepts = (range, text) =>
    allowsEdit(
      ranges,
      code,
      model.getOffsetAt(range.getStartPosition()),
      model.getOffsetAt(range.getEndPosition()),
      text
    );
  model.pushEditOperations = function (before, edits, compute) {
    if (
      ranges.length &&
      edits.some(
        (edit) => !accepts(monaco.Range.lift(edit.range), edit.text || "")
      )
    ) {
      if (Date.now() - lastNotice > 1500) {
        quickcommand.showMessageBox(
          "变量名和括号不可编辑",
          "warning",
          1300,
          "bottom"
        );
        lastNotice = Date.now();
      }
      return before;
    }
    return push.call(this, before, edits, compute);
  };

  // 选中可见的整个变量时，把隐藏的分隔符也纳入复制、剪切和替换范围。
  const selectionChange = editor.onDidChangeCursorSelection(
    ({ selection, secondarySelections }) => {
      if (selection.isEmpty() || secondarySelections.length || !ranges.length)
        return;
      let from = model.getOffsetAt(selection.getStartPosition());
      let to = model.getOffsetAt(selection.getEndPosition());
      for (const { start, end } of ranges) {
        if (start > to) break;
        if (from <= start + 2 && to >= end - 2) {
          from = Math.min(from, start);
          to = Math.max(to, end);
        }
      }
      const range = rangeAt(model, from, to);
      if (!range.equalsRange(selection))
        editor.setSelection(
          monaco.Selection.fromRange(range, selection.getDirection())
        );
    }
  );

  // 从外侧按删除键时一次删除整项。左右键跳过只读段，停在可编辑参数两侧。
  const keys = editor.onKeyDown((event) => {
    if (
      !ranges.length ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.browserEvent.isComposing
    )
      return;
    const { Backspace, Delete, LeftArrow, RightArrow } = monaco.KeyCode;
    const key = event.keyCode;
    if (![Backspace, Delete, LeftArrow, RightArrow].includes(key)) return;
    const selections = editor.getSelections();
    if (selections.length !== 1 || !selections[0].isEmpty()) return;
    const offset = model.getOffsetAt(editor.getPosition());
    const left = key === Backspace || key === LeftArrow;
    const token = ranges.find(({ start, end }) =>
      left ? offset > start && offset <= end : offset >= start && offset < end
    );
    if (!token) return;
    const { start, end, field } = token;
    const deleting = key === Backspace || key === Delete;
    let target = left ? start : end;
    if (deleting) {
      if (offset !== (left ? end : start)) return;
      target = start;
    } else if (field !== null) {
      if (left && offset > end - 2) target = end - 2;
      else if (!left && offset < field) target = field;
      else if (left ? offset > field : offset < end - 2) return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (deleting) {
      editor.pushUndoStop();
      editor.executeEdits("variable-delete", [
        { range: rangeAt(model, start, end), text: "" },
      ]);
      editor.pushUndoStop();
    }
    editor.setPosition(model.getPositionAt(target));
  });

  return {
    refresh,
    accepts,
    insert(label) {
      const selection = editor.getSelection();
      const pos = selection.getStartPosition();
      const offset = model.getOffsetAt(pos);
      const inString = insideString(model, pos);
      const { text, start, end } = variableInsertion(label, inString);
      editor.focus();
      if (!accepts(selection, text)) {
        quickcommand.showMessageBox(
          "请将光标移到变量外，或选中整个变量",
          "warning"
        );
        return;
      }
      editor.pushUndoStop();
      editor.executeEdits("variable-insert", [{ range: selection, text }]);
      editor.pushUndoStop();
      editor.setSelection(rangeAt(model, offset + start, offset + end));
      editor.revealPositionInCenterIfOutsideViewport(editor.getPosition());
    },
    dispose() {
      model.pushEditOperations = push;
      provider.dispose();
      changes.dispose();
      selectionChange.dispose();
      keys.dispose();
    },
  };
}
