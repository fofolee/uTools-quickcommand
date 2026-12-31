import { newVarInputVal } from "js/composer/varInputValManager";

// 图片格式选项
const IMAGE_FORMATS = [
  { label: "JPEG", value: "jpeg" },
  { label: "PNG", value: "png" },
  { label: "WebP", value: "webp" },
];

// 水印位置选项
const WATERMARK_POSITIONS = [
  { label: "左上角", value: "topLeft" },
  { label: "右上角", value: "topRight" },
  { label: "左下角", value: "bottomLeft" },
  { label: "右下角", value: "bottomRight" },
  { label: "居中", value: "center" },
];

function imagePath(save, multiple = false, limited = false) {
  const extensions = limited
    ? ["jpg", "jpeg", "webp"]
    : ["jpg", "jpeg", "png", "webp", "avif"];
  if (!save) extensions.push("gif", "tif", "tiff", "svg");
  return {
    label: save ? "输出文件" : multiple ? "输入图片列表" : "输入文件",
    component: "VariableInput",
    options: {
      dialog: {
        type: save ? "save" : "open",
        options: {
          title: save ? "另存为新图片" : "选择图片",
          filters: [{ name: "图片", extensions }],
          ...(!save && {
            properties: multiple
              ? ["openFile", "multiSelections"]
              : ["openFile"],
          }),
        },
      },
    },
  };
}

function sharpNode(section, key, label, icon, keywords, description, ...fields) {
  const formats = key === "fitSize" ? "JPG 或 WebP" : "JPG、PNG、WebP 或 AVIF";
  return {
    section,
    value: "quickcomposer.image." + key,
    label,
    icon,
    keywords: "sharp " + keywords,
    description:
      `需 uTools 8.0+。仅静态图片，自动校正方向并清除元数据。请另存为新的 ${formats} 文件。` +
      description,
    asyncMode: "await",
    config: [
      imagePath(false, key === "stitch"),
      imagePath(true, false, key === "fitSize"),
      ...fields,
    ],
    outputs: { label: "输出图片路径", suggestName: "imagePath" },
  };
}
const numberField = (label, defaultValue, min, max) => ({
  component: "NumberInput",
  label,
  defaultValue,
  min,
  max,
  step: 1,
});

export const imageCommands = {
  label: "图片操作",
  icon: "image",
  defaultOpened: false,
  commands: [
    {
      section: "基础编辑",
      value: "quickcomposer.image.analyze",
      label: "图片信息",
      icon: "analytics",
      asyncMode: "await",
      config: [
        {
          label: "图片文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
      ],
      outputs: {
        label: "图片信息",
        suggestName: "imageInfo",
        structure: {
          width: { label: "宽度", suggestName: "imageWidth" },
          height: { label: "高度", suggestName: "imageHeight" },
          aspectRatio: { label: "宽高比", suggestName: "imageAspectRatio" },
          resolution: { label: "分辨率", suggestName: "imageResolution" },
          type: { label: "类型", suggestName: "imageType" },
          format: { label: "格式", suggestName: "imageFormat" },
          size: { label: "大小", suggestName: "imageSize" },
          bytes: { label: "字节", suggestName: "imageBytes" },
          createTime: { label: "创建时间", suggestName: "imageCreateTime" },
          modifyTime: { label: "修改时间", suggestName: "imageModifyTime" },
          accessTime: { label: "访问时间", suggestName: "imageAccessTime" },
          path: { label: "路径", suggestName: "imagePath" },
          filename: { label: "文件名", suggestName: "imageFilename" },
          colorInfo: {
            label: "颜色信息",
            averageColor: {
              label: "平均RGBA",
              suggestName: "imageAverageRgba",
            },
            isTransparent: {
              label: "是否透明",
              suggestName: "imageIsTransparent",
            },
            hasAlphaChannel: {
              label: "是否包含Alpha通道",
              suggestName: "imageHasAlphaChannel",
            },
          },
          exif: { label: "EXIF", suggestName: "imageExif" },
          rawExif: { label: "原始EXIF", suggestName: "imageRawExif" },
          naturalWidth: { label: "自然宽度", suggestName: "imageNaturalWidth" },
          naturalHeight: {
            label: "自然高度",
            suggestName: "imageNaturalHeight",
          },
        },
      },
    },
    {
      section: "基础编辑",
      value: "quickcomposer.image.resize",
      label: "调整大小",
      keywords: "图片缩放 修改尺寸 分辨率 resize",
      icon: "aspect_ratio",
      asyncMode: "await",
      config: [
        {
          label: "输入文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
        {
          label: "输出文件",
          component: "VariableInput",
          icon: "save",
          width: 12,
          options: {
            dialog: {
              type: "save",
              options: {
                title: "保存图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
              },
            },
          },
        },
        {
          label: "宽度(像素)",
          component: "VariableInput",
          icon: "compare_arrows",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var", "100"),
        },
        {
          label: "高度(像素)",
          component: "VariableInput",
          icon: "height",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var", "100"),
        },
        {
          label: "保持宽高比",
          component: "QSelect",
          icon: "aspect_ratio",
          width: 6,
          defaultValue: "true",
          options: [
            { label: "是", value: "true" },
            { label: "否", value: "false" },
          ],
        },
        {
          label: "图片质量(0-1)",
          component: "NumberInput",
          icon: "high_quality",
          width: 6,
          max: 1,
          min: 0,
          step: 0.05,
          defaultValue: 0.92,
        },
      ],
    },
    {
      section: "基础编辑",
      value: "quickcomposer.image.rotate",
      label: "旋转图片",
      icon: "rotate_right",
      asyncMode: "await",
      config: [
        {
          label: "输入文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
        {
          label: "输出文件",
          component: "VariableInput",
          icon: "save",
          width: 12,
          options: {
            dialog: {
              type: "save",
              options: {
                title: "保存图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
              },
            },
          },
        },
        {
          label: "旋转角度",
          component: "NumberInput",
          icon: "rotate_right",
          width: 6,
          step: 90,
          defaultValue: 90,
        },
        {
          label: "图片质量(0-1)",
          component: "NumberInput",
          icon: "high_quality",
          width: 6,
          max: 1,
          min: 0,
          step: 0.05,
          defaultValue: 0.92,
        },
      ],
    },
    {
      section: "基础编辑",
      value: "quickcomposer.image.crop",
      label: "裁剪图片",
      icon: "crop",
      asyncMode: "await",
      config: [
        {
          label: "输入文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
        {
          label: "输出文件",
          component: "VariableInput",
          icon: "save",
          width: 12,
          options: {
            dialog: {
              type: "save",
              options: {
                title: "保存图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
              },
            },
          },
        },
        {
          label: "起始X坐标",
          component: "VariableInput",
          icon: "arrow_right",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var", "0"),
        },
        {
          label: "起始Y坐标",
          component: "VariableInput",
          icon: "arrow_downward",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var", "0"),
        },
        {
          label: "裁剪宽度",
          component: "VariableInput",
          icon: "compare_arrows",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var"),
        },
        {
          label: "裁剪高度",
          component: "VariableInput",
          icon: "height",
          width: 6,
          disableToggleType: true,
          defaultValue: newVarInputVal("var"),
        },
        {
          label: "图片质量(0-1)",
          component: "NumberInput",
          icon: "high_quality",
          width: 12,
          max: 1,
          min: 0,
          step: 0.05,
          defaultValue: 0.92,
        },
      ],
    },
    {
      section: "合成与处理",
      value: "quickcomposer.image.watermark",
      label: "添加水印",
      icon: "format_color_text",
      asyncMode: "await",
      config: [
        {
          label: "输入文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
        {
          label: "输出文件",
          component: "VariableInput",
          icon: "save",
          width: 12,
          options: {
            dialog: {
              type: "save",
              options: {
                title: "保存图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
              },
            },
          },
        },
        {
          label: "水印文字",
          component: "VariableInput",
          icon: "text_fields",
          width: 12,
          defaultValue: newVarInputVal("str", "水印文字"),
        },
        {
          label: "字体设置",
          component: "VariableInput",
          icon: "font_download",
          width: 6,
          defaultValue: newVarInputVal("str", "24px Arial"),
        },
        {
          label: "文字颜色",
          component: "VariableInput",
          icon: "format_color_text",
          width: 6,
          defaultValue: newVarInputVal("str", "rgba(255, 255, 255, 0.5)"),
        },
        {
          label: "位置",
          component: "QSelect",
          icon: "place",
          width: 6,
          defaultValue: "bottomRight",
          options: WATERMARK_POSITIONS,
        },
        {
          label: "边距",
          component: "NumberInput",
          icon: "space_bar",
          min: 0,
          step: 10,
          width: 6,
          defaultValue: 20,
        },
        {
          label: "不透明度(0-1)",
          component: "NumberInput",
          icon: "opacity",
          max: 1,
          min: 0,
          step: 0.05,
          width: 6,
          defaultValue: 0.5,
        },
        {
          label: "图片质量(0-1)",
          component: "NumberInput",
          icon: "high_quality",
          max: 1,
          min: 0,
          step: 0.05,
          width: 6,
          defaultValue: 0.92,
        },
      ],
    },
    {
      section: "压缩与转换",
      value: "quickcomposer.image.convert",
      label: "格式转换",
      keywords: "图片转格式 jpg png webp 转换图片",
      icon: "transform",
      asyncMode: "await",
      config: [
        {
          label: "输入文件",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
                properties: ["openFile", "showHiddenFiles"],
              },
            },
          },
        },
        {
          label: "输出文件",
          component: "VariableInput",
          icon: "save",
          width: 12,
          options: {
            dialog: {
              type: "save",
              options: {
                title: "保存图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["jpg", "jpeg", "png", "webp"],
                  },
                ],
              },
            },
          },
        },
        {
          label: "输出格式",
          component: "QSelect",
          icon: "transform",
          width: 6,
          defaultValue: "jpeg",
          options: IMAGE_FORMATS,
        },
        {
          label: "图片质量(0-1)",
          component: "NumberInput",
          icon: "high_quality",
          width: 6,
          max: 1,
          min: 0,
          step: 0.05,
          defaultValue: 0.92,
        },
      ],
    },
    {
      section: "压缩与转换",
      value: "quickcomposer.image.pngToIcon",
      label: "PNG转图标",
      neverHasOutput: true,
      icon: "transform",
      config: [
        {
          label: "PNG路径/Base64",
          component: "VariableInput",
          icon: "image",
          width: 12,
          options: {
            dialog: {
              type: "open",
              options: {
                title: "选择图片",
                filters: [
                  {
                    name: "图片文件",
                    extensions: ["png"],
                  },
                ],
                properties: ["openFile", "multiSelections"],
              },
            },
          },
        },
        {
          label: "输出目录",
          component: "VariableInput",
          icon: "save",
          width: 9,
          defaultValue: newVarInputVal("str", window.utools.getPath("desktop")),
          options: {
            dialog: {
              type: "save",
              options: {
                title: "选择输出目录",
                defaultPath: ".",
                properties: ["openDirectory"],
              },
            },
          },
        },
        {
          label: "输出格式",
          component: "QSelect",
          icon: "transform",
          width: 3,
          defaultValue: "ico",
          options: ["ico", "icns"],
        },
      ],
    },
    sharpNode(
      "压缩与转换",
      "fitSize",
      "压缩到指定大小",
      "photo_size_select_small",
      "限制体积 压缩到KB 证件照 图片大小 上传限制",
      "优先保留原尺寸，质量降低后仍超限才缩小尺寸。",
      numberField("文件上限（KB）", 200, 1, 102400)
    ),
    sharpNode(
      "合成与处理",
      "stitch",
      "拼接长图",
      "view_agenda",
      "长截图 图片拼接 拼图 合并图片 横向 纵向",
      "选择 2 至 50 张图片或引用路径数组，按数组顺序排列，空白处填白。",
      {
        component: "QSelect",
        label: "拼接方向",
        defaultValue: "vertical",
        options: [
          { label: "纵向", value: "vertical" },
          { label: "横向", value: "horizontal" },
        ],
      },
      numberField("间距（像素）", 0, 0, 2000)
    ),
    sharpNode(
      "合成与处理",
      "redact",
      "遮挡敏感区域",
      "visibility_off",
      "截图打码 黑块 涂黑 隐私 遮盖 脱敏",
      "以校正方向后的左上角为原点，用不透明黑块覆盖指定矩形。",
      numberField("左侧 X", 0, 0, 32768),
      numberField("顶部 Y", 0, 0, 32768),
      numberField("区域宽度", 100, 1, 32768),
      numberField("区域高度", 40, 1, 32768)
    ),
    sharpNode(
      "压缩与转换",
      "compress",
      "压缩图片",
      "compress",
      "图片压缩 瘦身 清除元数据 去除EXIF 隐私 自动校正方向 avif webp",
      "PNG 使用无损压缩，质量仅影响其他格式。JPEG 透明区域填白。",
      numberField("质量", 85, 1, 100)
    ),
    sharpNode(
      "基础编辑",
      "trim",
      "自动裁边",
      "crop_free",
      "去白边 去黑边 去透明边 去边框 trim",
      "以左上角为背景，容差越大裁掉的近似色越多。",
      numberField("颜色容差", 10, 0, 255)
    ),
    sharpNode(
      "合成与处理",
      "fillBackground",
      "透明背景填色",
      "format_color_fill",
      "透明底 白底 换底色 flatten",
      "仅填充透明区域。",
      {
        label: "背景颜色",
        component: "VariableInput",
        defaultValue: newVarInputVal("str", "#ffffff"),
      }
    ),
    sharpNode(
      "压缩与转换",
      "thumbnail",
      "生成缩略图",
      "photo_size_select_small",
      "头像 封面 等比 居中裁剪 缩图",
      "等比缩放并居中裁满目标尺寸。",
      numberField("宽度（像素）", 320, 1, 16384),
      numberField("高度（像素）", 320, 1, 16384)
    ),
    sharpNode(
      "合成与处理",
      "filter",
      "图片滤镜",
      "filter",
      "灰度 黑白 高斯模糊 锐化 反色 负片 自动对比度",
      "",
      {
        label: "滤镜",
        component: "QSelect",
        defaultValue: "greyscale",
        options: [
          { label: "灰度", value: "greyscale" },
          { label: "模糊", value: "blur" },
          { label: "锐化", value: "sharpen" },
          { label: "反色", value: "negate" },
          { label: "自动对比度", value: "normalise" },
        ],
      }
    ),
  ],
};
