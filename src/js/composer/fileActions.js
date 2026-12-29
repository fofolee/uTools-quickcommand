export const fileActions = [
  ["read", "file_open", "读取"],
  ["write", "note_add", "写入 / 创建"],
  ["list", "folder_open", "列目录"],
  ["detect", "find_in_page", "识别文件类型"],
  ["stat", "info_outline", "状态"],
  ["transfer", "drive_file_move", "复制移动"],
  ["permission", "shield", "权限"],
  ["delete", "delete_outline", "删除"],
];
export const fileActionName = (key) =>
  fileActions.find(([id]) => id === key)?.[2] || "文件操作";
