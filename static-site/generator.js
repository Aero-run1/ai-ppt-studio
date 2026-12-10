/* AI PPT Studio —— 内容与绘制逻辑（纯函数，可浏览器也可 Node 运行）
 * 生成引擎：PptxGenJS 4.0.1 (MIT)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AIPptGenerator = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FONT = 'Microsoft YaHei';

  const THEMES = {
    midnight: { bg: '0B1020', fg: 'F5F7FF', muted: '9AA4C0', accent: '5B8CFF', accentSoft: '1B2544' },
    paper: { bg: 'F7F5F0', fg: '1F2328', muted: '6B7280', accent: 'C2410C', accentSoft: 'EDE7DC' },
    ocean: { bg: '062B3A', fg: 'EAF6FA', muted: '8FB8C4', accent: '2DD4BF', accentSoft: '0B3C4E' }
  };

  const TITLES = [
    '背景与问题', '核心思路', '关键能力', '落地路径', '衡量指标',
    '风险与应对', '下一步', '目标用户', '方案对比', '实施步骤'
  ];

  const TEMPLATES = {
    '背景与问题': ['为什么现在要关注「{topic}」', '当前做法的主要痛点', '不做会付出的代价', '本次要解决的边界'],
    '核心思路': ['用一句话定义目标', '关键假设与前提条件', '整体解决路径', '与传统方案的本质差异'],
    '关键能力': ['能力一：内容结构化', '能力二：版式自动化', '能力三：风格一致性', '能力四：可编辑交付'],
    '落地路径': ['阶段一：最小闭环验证', '阶段二：模板与主题扩充', '阶段三：接入真实业务数据'],
    '衡量指标': ['产出效率：从想法到成稿的耗时', '质量：返工率与人工修改量', '覆盖度：可复用版式数量'],
    '风险与应对': ['模型幻觉：结构约束 + 人工复核兜底', '版式溢出：文本长度上限 + 自动缩排', '依赖不可用：离线生成降级'],
    '下一步': ['确定首批试用场景', '沉淀 3 套主题模板', '建立质量评估清单'],
    '目标用户': ['谁最需要这套方案', '他们的典型使用场景', '他们现在怎么解决', '他们最在意什么'],
    '方案对比': ['传统方式：全人工排版', '半自动：模板加手工调整', '本方案：结构化输入直接生成', '差异总结：省在哪一步'],
    '实施步骤': ['第一步：确定输入格式', '第二步：搭通生成链路', '第三步：接入真实内容试跑', '第四步：建立验收标准']
  };

  const TABLE_SPEC = {
    headers: ['阶段', '时间', '关键动作', '产出', '负责人'],
    rows: [
      ['阶段一', '第 1–2 周', '最小闭环', '可运行脚本', '生成工程师'],
      ['阶段二', '第 3–5 周', '模板扩充', '3 套主题与版式', '架构师'],
      ['阶段三', '第 6–8 周', '业务接入', '真实场景试点', '验收工程师']
    ]
  };

  const KPI_SPEC = {
    title: '关键指标',
    subtitle: '以下为目标值，汇报前替换为真实数据',
    stats: [
      ['3×', '目标：成稿提速'],
      ['−60%', '目标：人工返工下降'],
      ['10', '可复用版式']
    ],
    notes: '先念数字，再解释口径，避免听众自己猜。'
  };

  const COLUMN_FILLERS = [
    {
      title: '短期与长期',
      leftTitle: '短期',
      left: ['先跑通生成闭环', '用离线模式验证结构', '收集真实反馈'],
      rightTitle: '长期',
      right: ['沉淀品牌模板', '接入在线模型', '形成可复用资产'],
      notes: '先讲短期怎么落地，再讲长期价值。'
    },
    {
      title: '收益与成本',
      leftTitle: '收益',
      left: ['成稿时间下降', '风格统一', '模板可复用'],
      rightTitle: '成本',
      right: ['模板建设的一次投入', '内容审核的人力', '模型调用费用'],
      notes: '主动讲成本，比只讲收益更可信。'
    },
    {
      title: '做与不做',
      leftTitle: '继续人工',
      left: ['每份稿子从头排版', '风格随人波动', '经验难以沉淀'],
      rightTitle: '采用方案',
      right: ['结构化输入直接出稿', '主题与版式统一', '模板持续复用'],
      notes: '用对比收束，把选择摆到听众面前。'
    }
  ];

  // ---------- 内容结构 ----------

  function fill(text, topic) {
    return text.split('{topic}').join(topic);
  }

  function bulletsSlide(key, topic, title) {
    return {
      layout: 'bullets',
      title: title || key,
      bullets: TEMPLATES[key].map(function (item) { return fill(item, topic); }),
      notes: '围绕「' + key + '」展开，控制在 90 秒内。'
    };
  }

  function extendedSlide(key, topic, title, repeat) {
    return {
      layout: 'bullets',
      title: title,
      bullets: TEMPLATES[key].map(function (item) { return fill(item, topic) + '（补充视角 ' + repeat + '）'; }),
      notes: '围绕「' + key + '」的补充视角，控制在 60 秒内。'
    };
  }

  function subtitle(audience) {
    return (audience ? '面向' + audience : '面向通用听众') + '：讲清关键判断、取舍与下一步';
  }

  function buildDeck(config) {
    const topic = config.topic.trim();
    const count = Math.max(4, Math.min(config.slides || 8, 20));
    const useDivider = count >= 6;
    const contentCount = Math.max(1, count - (useDivider ? 4 : 3));

    const sections = [bulletsSlide('背景与问题', topic)];

    if (sections.length < contentCount) {
      sections.push({
        layout: 'two_column',
        title: '现状与目标',
        leftTitle: '现状',
        left: ['人工排版耗时', '风格不统一', '复用成本高'],
        rightTitle: '目标',
        right: ['结构化输入一键成稿', '主题与版式统一', '模板沉淀可复用'],
        notes: '先讲现状的痛，再给目标，形成对比。'
      });
    }

    if (sections.length < contentCount) {
      sections.push({
        layout: 'kpi',
        title: KPI_SPEC.title,
        subtitle: KPI_SPEC.subtitle,
        stats: KPI_SPEC.stats.map(function (item) { return item.slice(); }),
        notes: KPI_SPEC.notes
      });
    }

    if (sections.length < contentCount) {
      sections.push({
        layout: 'table',
        title: '里程碑规划',
        headers: TABLE_SPEC.headers,
        rows: TABLE_SPEC.rows.map(function (row) { return row.slice(); }),
        notes: '时间与负责人为占位，汇报前需替换为真实排期。'
      });
    }

    if (sections.length < contentCount) {
      sections.push({
        layout: 'quote',
        title: '设计原则',
        quote: '把重复的排版交给机器，把判断和表达留给人。',
        quoteBy: '— 本项目的设计原则',
        notes: '停顿两秒再念，让这句话落地。'
      });
    }

    const used = {};
    sections.forEach(function (item) { used[item.title] = true; });
    let repeatIndex = 0;
    let columnIndex = 0;
    let bulletStreak = sections.length && sections[sections.length - 1].layout === 'bullets' ? 1 : 0;

    while (sections.length < contentCount) {
      if (bulletStreak >= 2 && columnIndex < COLUMN_FILLERS.length) {
        const filler = COLUMN_FILLERS[columnIndex];
        columnIndex += 1;
        sections.push({
          layout: 'two_column',
          title: filler.title,
          leftTitle: filler.leftTitle,
          left: filler.left.slice(),
          rightTitle: filler.rightTitle,
          right: filler.right.slice(),
          notes: filler.notes
        });
        used[filler.title] = true;
        bulletStreak = 0;
        continue;
      }

      if (bulletStreak >= 2) {
        sections.push({
          layout: 'section',
          title: '02  进一步展开',
          subtitle: '补充视角与落地细节',
          notes: '过渡页：换口气，进入下一组内容。'
        });
        bulletStreak = 0;
        continue;
      }

      const base = TITLES.find(function (name) { return !used[name]; });
      if (base) {
        sections.push(bulletsSlide(base, topic));
        used[base] = true;
        bulletStreak += 1;
        continue;
      }

      let repeat = 2;
      const name = TITLES[repeatIndex % TITLES.length];
      let title = name + '（' + repeat + '）';
      while (used[title]) {
        repeat += 1;
        title = name + '（' + repeat + '）';
      }
      sections.push(extendedSlide(name, topic, title, repeat));
      used[title] = true;
      repeatIndex += 1;
      bulletStreak += 1;
    }

    let slides = [{
      layout: 'title',
      title: topic,
      subtitle: subtitle(config.audience),
      notes: '开场：一句话说明主题与听众收益。'
    }, {
      layout: 'bullets',
      title: '目录',
      bullets: [],
      notes: '按页码顺序讲，每部分控制在 2 分钟内。'
    }];

    if (useDivider) {
      slides.push({
        layout: 'section',
        title: '01  从问题到方案',
        subtitle: '先看现状与痛点，再给路径与里程碑',
        notes: '过渡页：一句话交代接下来讲什么。'
      });
    }

    slides = slides.concat(sections);
    slides.push({
      layout: 'closing',
      title: '谢谢',
      subtitle: '欢迎交流与指正',
      notes: '收尾：给出明确的下一步行动号召。'
    });

    if (slides.length > count) {
      slides = slides.slice(0, count - 1).concat([slides[slides.length - 1]]);
    }

    slides[1] = {
      layout: 'bullets',
      title: '目录',
      bullets: slides.slice(2, -1)
        .map(function (slide, index) { return { slide: slide, page: index + 3 }; })
        .filter(function (item) { return item.slide.layout !== 'section'; })
        .map(function (item) { return item.slide.title + '    ·    第 ' + item.page + ' 页'; }),
      notes: '按页码顺序讲，每部分控制在 2 分钟内。'
    };

    slides.forEach(function (slide, index) {
      if (!slide.notes) {
        slide.notes = slide.layout === 'closing'
          ? '收尾：给出明确的下一步行动号召。'
          : '第 ' + (index + 1) + ' 页「' + (slide.title || '本页') + '」：先结论后展开，控制在 60 秒内。';
      }
    });

    return slides;
  }

  // ---------- 背景与配色 ----------

  function hexToRgb(hex) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }

  function toHex(rgb) {
    return rgb.map(function (value) {
      return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }

  function mix(base, other, ratio) {
    const a = hexToRgb(base);
    const b = hexToRgb(other);
    return toHex(a.map(function (value, index) { return value * (1 - ratio) + b[index] * ratio; }));
  }

  function luminance(hex) {
    const channels = hexToRgb(hex).map(function (value) {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function contrast(first, second) {
    const a = luminance(first);
    const b = luminance(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  /** 根据背景设置解析最终配色；纯色背景会自动挑可读的文字与强调色。 */
  function resolveTheme(config) {
    const base = THEMES[config.theme] || THEMES.midnight;
    const background = config.background || { type: 'theme' };

    if (background.type === 'color') {
      const color = String(background.color || '').replace('#', '').toUpperCase();
      if (/^[0-9A-F]{6}$/.test(color)) {
        const light = luminance(color) > 0.45;
        const fg = light ? '1F2328' : 'F5F7FF';
        const muted = light ? '6B7280' : '9AA4C0';
        let accent = base.accent;
        if (contrast(accent, color) < 3) accent = light ? 'C2410C' : '5B8CFF';
        return {
          theme: { bg: color, fg: fg, muted: muted, accent: accent, accentSoft: mix(color, accent, 0.18) },
          image: null
        };
      }
    }

    if (background.type === 'image' && background.imageData) {
      return { theme: base, image: background.imageData };
    }

    return { theme: base, image: null };
  }

  // ---------- 绘制 ----------

  function addRect(pptx, slide, x, y, w, h, color) {
    slide.addShape(pptx.ShapeType.rect, {
      x: x, y: y, w: w, h: h,
      fill: { color: color },
      line: { color: color, width: 0 }
    });
  }

  function addText(slide, text, options) {
    slide.addText(text, Object.assign({
      fontFace: FONT, margin: 0, valign: 'top', color: '000000'
    }, options));
  }

  function addBullets(slide, items, x, y, w, h, theme, fontSize) {
    const list = items && items.length ? items : ['（本页暂无内容）'];
    const runs = list.map(function (item) {
      return {
        text: '▸  ' + item,
        options: {
          breakLine: true,
          paraSpaceAfter: 12,
          fontSize: fontSize,
          color: theme.fg,
          lineSpacingMultiple: 1.4
        }
      };
    });
    slide.addText(runs, { x: x, y: y, w: w, h: h, fontFace: FONT, margin: 0, valign: 'top' });
  }

  function fitSize(text, sizes, limits) {
    const length = (text || '').length;
    if (length <= limits[0]) return sizes[0];
    if (length <= limits[1]) return sizes[1];
    return sizes[2];
  }

  function addPageBadge(pptx, slide, theme, page, style) {
    if (page <= 1) return;
    const size = 0.42;
    const x = 13.333 - 0.95 - size;
    const y = 7.5 - 0.66;
    const shapeType = style === 'sharp'
      ? pptx.ShapeType.rect
      : style === 'rounded' ? pptx.ShapeType.roundRect : pptx.ShapeType.ellipse;
    slide.addShape(shapeType, {
      x: x, y: y, w: size, h: size,
      fill: { color: theme.accent },
      line: { color: theme.accent, width: 0 },
      rectRadius: 0.12
    });
    addText(slide, String(page), {
      x: x, y: y, w: size, h: size,
      fontSize: 11, color: theme.bg, bold: true, align: 'center', valign: 'mid'
    });
  }

  function addFooter(pptx, slide, theme, page, deckTitle, showTitle, config) {
    if (showTitle) {
      const title = deckTitle.length > 12 ? deckTitle.slice(0, 12) + '…' : deckTitle;
      addText(slide, title, {
        x: 0.95, y: 6.95, w: 9.5, h: 0.3,
        fontSize: 9, color: theme.muted, valign: 'mid'
      });
    }
    if (!config || config.showPageNumbers !== false) {
      addPageBadge(pptx, slide, theme, page, config ? config.style : 'soft');
    }
  }

  const RENDERERS = {
    title: function (pptx, slide, spec, theme) {
      addRect(pptx, slide, 0.95, 2.02, 1.15, 0.10, theme.accent);
      addText(slide, spec.title, {
        x: 0.95, y: 2.32, w: 11.4, h: 2.0,
        fontSize: fitSize(spec.title, [46, 40, 34], [14, 22]),
        bold: true, color: theme.fg, lineSpacingMultiple: 1.1
      });
      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 0.95, y: 4.55, w: 9.6, h: 0.9,
          fontSize: 20, color: theme.muted
        });
      }
    },

    section: function (pptx, slide, spec, theme) {
      addRect(pptx, slide, 0.95, 2.55, 0.09, 1.55, theme.accent);
      addText(slide, spec.title, {
        x: 1.40, y: 2.55, w: 10.8, h: 1.0,
        fontSize: fitSize(spec.title, [40, 34, 30], [12, 20]),
        bold: true, color: theme.fg
      });
      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 1.45, y: 3.60, w: 10.4, h: 0.7,
          fontSize: 18, color: theme.muted
        });
      }
    },

    bullets: function (pptx, slide, spec, theme, page) {
      addText(slide, spec.title, {
        x: 0.95, y: 1.16, w: 11.4, h: 0.95,
        fontSize: fitSize(spec.title, [34, 30, 26], [16, 24]),
        bold: true, color: theme.fg
      });
      addBullets(slide, spec.bullets, 0.98, 2.30, 11.05, 4.2, theme, 20);
    },

    two_column: function (pptx, slide, spec, theme, page) {
      addText(slide, spec.title, {
        x: 0.95, y: 1.16, w: 11.4, h: 0.95,
        fontSize: fitSize(spec.title, [34, 30, 26], [16, 24]),
        bold: true, color: theme.fg
      });
      const columnW = (11.43 - 0.7) / 2;
      const columns = [
        { x: 0.95, heading: spec.leftTitle || '左栏', items: spec.left },
        { x: 0.95 + columnW + 0.7, heading: spec.rightTitle || '右栏', items: spec.right }
      ];

      columns.forEach(function (column) {
        addText(slide, column.heading, {
          x: column.x, y: 2.20, w: columnW, h: 0.45,
          fontSize: 18, bold: true, color: theme.accent
        });
        addRect(pptx, slide, column.x, 2.72, columnW, 0.02, theme.accentSoft);
        addBullets(slide, column.items, column.x, 2.95, columnW, 3.5, theme, 17);
      });
    },

    quote: function (pptx, slide, spec, theme, page) {
      if (spec.title) {
        addText(slide, spec.title, {
          x: 0.95, y: 1.16, w: 11.4, h: 0.95,
          fontSize: fitSize(spec.title, [34, 30, 26], [16, 24]),
          bold: true, color: theme.fg
        });
      }
      addRect(pptx, slide, 6.2165, 2.45, 0.9, 0.08, theme.accent);
      addText(slide, '“' + (spec.quote || spec.title) + '”', {
        x: 1.55, y: 2.85, w: 10.23, h: 1.9,
        fontSize: 32, bold: true, color: theme.fg, align: 'center',
        valign: 'mid', lineSpacingMultiple: 1.3
      });
      if (spec.quoteBy) {
        addText(slide, spec.quoteBy, {
          x: 0.95, y: 5.05, w: 11.43, h: 0.5,
          fontSize: 17, color: theme.muted, align: 'center'
        });
      }
    },

    table: function (pptx, slide, spec, theme, page) {
      addText(slide, spec.title, {
        x: 0.95, y: 1.16, w: 11.4, h: 0.95,
        fontSize: fitSize(spec.title, [34, 30, 26], [16, 24]),
        bold: true, color: theme.fg
      });

      const headers = spec.headers.map(function (text) {
        return {
          text: text,
          options: {
            fill: { color: theme.accent }, color: theme.bg,
            bold: true, fontSize: 14, fontFace: FONT, valign: 'middle'
          }
        };
      });

      const rows = spec.rows.map(function (row, index) {
        return row.map(function (cell) {
          return {
            text: cell,
            options: {
              fill: { color: index % 2 === 0 ? theme.accentSoft : theme.bg },
              color: theme.fg, fontSize: 13, fontFace: FONT, valign: 'middle'
            }
          };
        });
      });

      slide.addTable([headers].concat(rows), {
        x: 0.95, y: 2.20, w: 11.43,
        colW: [2.0, 1.9, 2.5, 2.9, 2.1], rowH: 0.52,
        border: { type: 'solid', pt: 1, color: theme.accentSoft },
        valign: 'middle', fontFace: FONT
      });
    },

    kpi: function (pptx, slide, spec, theme, page) {
      addText(slide, spec.title, {
        x: 0.95, y: 1.16, w: 11.4, h: 0.95,
        fontSize: fitSize(spec.title, [34, 30, 26], [16, 24]),
        bold: true, color: theme.fg
      });

      const stats = (spec.stats && spec.stats.length ? spec.stats : [['—', '暂无数据']]).slice(0, 4);
      const gap = 0.45;
      const width = (11.43 - gap * (stats.length - 1)) / stats.length;

      stats.forEach(function (item, index) {
        const x = 0.95 + index * (width + gap);
        if (index > 0) {
          addRect(pptx, slide, x - gap / 2, 2.80, 0.015, 2.0, theme.accentSoft);
        }
        addText(slide, String(item[0]), {
          x: x, y: 2.70, w: width, h: 1.25,
          fontSize: fitSize(String(item[0]), [64, 52, 40], [4, 7]),
          bold: true, color: theme.accent
        });
        addText(slide, String(item[1]), {
          x: x, y: 4.05, w: width, h: 0.9,
          fontSize: 15, color: theme.muted, lineSpacingMultiple: 1.3
        });
      });

      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 0.95, y: 5.35, w: 11.43, h: 0.8,
          fontSize: 17, color: theme.muted
        });
      }
    },

    image: function (pptx, slide, spec, theme) {
      if (spec.imageData) {
        slide.addImage({
          data: spec.imageData, x: 0, y: 0, w: 13.333, h: 7.5,
          sizing: { type: 'cover', w: 13.333, h: 7.5 }
        });
        slide.addShape(pptx.ShapeType.rect, {
          x: 0, y: 5.15, w: 13.333, h: 2.35,
          fill: { color: '000000', transparency: 45 },
          line: { color: '000000', width: 0 }
        });
      }
      if (spec.title) {
        addText(slide, spec.title, {
          x: 0.95, y: 5.55, w: 11.4, h: 0.9,
          fontSize: fitSize(spec.title, [40, 34, 28], [16, 24]),
          bold: true, color: 'FFFFFF'
        });
      }
      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 0.95, y: 6.45, w: 11.4, h: 0.4,
          fontSize: 14, color: 'E5E9F5'
        });
      }
    },

    closing: function (pptx, slide, spec, theme) {
      addText(slide, spec.title || '谢谢', {
        x: 0.95, y: 2.85, w: 11.43, h: 1.3,
        fontSize: fitSize(spec.title || '谢谢', [54, 46, 38], [6, 12]),
        bold: true, color: theme.fg, align: 'center'
      });
      addRect(pptx, slide, 6.1165, 4.25, 1.1, 0.08, theme.accent);
      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 0.95, y: 4.55, w: 11.43, h: 0.6,
          fontSize: 18, color: theme.muted, align: 'center'
        });
      }
    }
  };

  function createPresentation(PptxGenJS, config) {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'AI PPT Studio';
    pptx.title = config.topic;

    const resolved = resolveTheme(config);
    const theme = resolved.theme;
    const backgroundImage = resolved.image;
    const slides = (config.outline && config.outline.length) ? config.outline : buildDeck(config);

    slides.forEach(function (spec, index) {
      const slide = pptx.addSlide();
      slide.background = { color: theme.bg };
      if (backgroundImage) {
        slide.addImage({
          data: backgroundImage, x: 0, y: 0, w: 13.333, h: 7.5,
          sizing: { type: 'cover', w: 13.333, h: 7.5 }
        });
        // 压一层半透明底色，保证文字在任何图片上都可读
        slide.addShape(pptx.ShapeType.rect, {
          x: 0, y: 0, w: 13.333, h: 7.5,
          fill: { color: theme.bg, transparency: 40 },
          line: { color: theme.bg, width: 0 }
        });
      }
      const render = RENDERERS[spec.layout] || RENDERERS.bullets;
      render(pptx, slide, spec, theme, index + 1);
      addFooter(pptx, slide, theme, index + 1, config.topic, index > 0, config);
      if (spec.notes) slide.addNotes(spec.notes);
    });

    return { pptx: pptx, count: slides.length };
  }

  async function generate(PptxGenJS, config) {
    const created = createPresentation(PptxGenJS, config);
    const blob = await created.pptx.write({ outputType: 'blob' });
    return { blob: blob, count: created.count };
  }

  return {
    buildDeck: buildDeck,
    createPresentation: createPresentation,
    generate: generate
  };
});
