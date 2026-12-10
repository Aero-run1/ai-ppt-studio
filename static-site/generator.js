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

  // 主题美化配方：只换配色与装饰，不改原文案
  const DECOR_RECIPES = [
    {
      label: '田径',
      test: /田径|短跑|长跑|中长跑|接力|跨栏|马拉松|起跑|跑道|跑步|冲刺|sprint|track|athletics|marathon/i,
      motif: 'track',
      accent: 'D9480F',
      soft: '3A1A10',
      tip: '起跑前三步要压低重心，先把步频带起来。',
      scenario: '田径训练 / 校运会 / 体能展示'
    },
    {
      label: '足球',
      test: /足球|球赛|世界杯|射门|soccer|football/i,
      motif: 'football',
      accent: '2E7D32',
      soft: '17351A',
      tip: '赛前 15 分钟动态热身，能降低拉伤风险。',
      scenario: '训练课 / 业余联赛 / 校园活动'
    },
    {
      label: '篮球',
      test: /篮球|nba|basketball|投篮/i,
      motif: 'court',
      accent: 'D97706',
      soft: '3A2412',
      tip: '落地时屈膝缓冲，减少踝关节压力。',
      scenario: '校队训练 / 社区联赛 / 体育课'
    },
    {
      label: '财务',
      test: /财务|预算|营收|利润|投资|成本|finance/i,
      motif: 'chart',
      accent: 'B45309',
      soft: '3A2A12',
      tip: '先看现金流，再看利润，避免账面好看但周转吃紧。',
      scenario: '预算评审 / 季度复盘 / 投资决策'
    },
    {
      label: '技术',
      test: /技术|算法|开发|系统|架构|\bAI\b|软件|tech/i,
      motif: 'grid',
      accent: '5B8CFF',
      soft: '1B2544',
      tip: '先跑通最小闭环，再扩展能力边界。',
      scenario: '技术分享 / 方案评审 / 项目启动'
    },
    {
      label: '健康',
      test: /健康|医疗|运动|康复|health|medical/i,
      motif: 'pulse',
      accent: '0F8B7A',
      soft: '0B3C3A',
      tip: '先讲风险与适用人群，再讲方法，避免误导。',
      scenario: '健康科普 / 患者沟通 / 康养课程'
    },
    {
      label: '教育',
      test: /教育|培训|课程|学习|教学|education/i,
      motif: 'circle',
      accent: 'B7791F',
      soft: '33280F',
      tip: '每页只讲一个知识点，留一道思考题。',
      scenario: '课堂 / 企业培训 / 公开课'
    },
    {
      label: '餐饮',
      test: /美食|餐饮|菜|咖啡|food|coffee/i,
      motif: 'circle',
      accent: 'C2410C',
      soft: '3A1512',
      tip: '先讲食材与口感，再讲做法与搭配。',
      scenario: '菜品介绍 / 门店培训 / 品牌故事'
    },
    {
      label: '自然环保',
      test: /自然|环保|绿色|环境|生态|nature|green/i,
      motif: 'leaf',
      accent: '3F7D3A',
      soft: '17301A',
      tip: '用数据说明变化，少用形容词。',
      scenario: '环保项目 / 公益宣讲 / 可持续发展'
    },
    {
      label: '音乐',
      test: /音乐|乐器|演奏|music|song/i,
      motif: 'wave',
      accent: '8B5CF6',
      soft: '2A163D',
      tip: '先给节奏与情绪，再讲技术细节。',
      scenario: '作品介绍 / 演出策划 / 音乐课'
    }
  ];

  function analyzeDecor(text, fallbackText) {
    const findRecipe = function (source) {
      const value = String(source || '');
      for (let index = 0; index < DECOR_RECIPES.length; index += 1) {
        if (DECOR_RECIPES[index].test.test(value)) return DECOR_RECIPES[index];
      }
      return null;
    };

    const own = findRecipe(text);
    if (own) {
      return {
        label: own.label, motif: own.motif,
        accent: own.accent, soft: own.soft,
        tip: own.tip, scenario: own.scenario
      };
    }

    // 本页没有关键词时，跟随整份稿子的主题；但不重复贴士，避免每页一句
    const inherited = findRecipe(fallbackText);
    if (inherited) {
      return {
        label: inherited.label, motif: inherited.motif,
        accent: inherited.accent, soft: inherited.soft,
        tip: null, scenario: null
      };
    }

    return { label: '中性线条', motif: 'grid', accent: null, soft: null, tip: null, scenario: null };
  }

  const COLUMN_FILLERS = [    {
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
      fontFace: FONT, margin: 0, valign: 'top', color: '000000', fit: 'shrink'
    }, options));
  }

  function addBullets(slide, items, x, y, w, h, theme, fontSize) {
    const list = items && items.length ? items : ['（本页暂无内容）'];
    const totalChars = list.join('').length;
    // 长内容按体量主动降字号，再交给 normAutofit 兜底
    const size = totalChars > 300 ? Math.min(fontSize, 13)
      : totalChars > 220 ? Math.min(fontSize, 15)
        : totalChars > 150 ? Math.min(fontSize, 17) : fontSize;
    const spacing = totalChars > 220 ? 6 : 10;

    const runs = list.map(function (item) {
      return {
        text: '▸  ' + item,
        options: {
          breakLine: true,
          paraSpaceAfter: spacing,
          fontSize: size,
          color: theme.fg,
          lineSpacingMultiple: 1.3
        }
      };
    });
    slide.addText(runs, {
      x: x, y: y, w: w, h: h,
      fontFace: FONT, margin: 0, valign: 'top', fit: 'shrink'
    });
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
      const picture = spec.images && spec.images[0];
      if (picture) {
        const place = placeImage(spec, { x: 7.45, y: 1.85, w: 5.0, h: 4.85 });
        const options = { data: picture, x: place.x, y: place.y, w: place.w, h: place.h };
        if (place.cover) options.sizing = { type: 'cover', w: place.w, h: place.h };
        slide.addImage(options);
      }
      addBullets(slide, spec.bullets, 0.98, 2.30, picture ? 6.15 : 11.05, 4.2, theme, 20);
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
      let bleed = true;
      if (spec.imageData) {
        const place = placeImage(spec, { x: 0, y: 0, w: 13.333, h: 7.5 });
        bleed = place.cover;
        const options = { data: spec.imageData, x: place.x, y: place.y, w: place.w, h: place.h };
        if (place.cover) options.sizing = { type: 'cover', w: place.w, h: place.h };
        slide.addImage(options);
        if (place.cover) {
          slide.addShape(pptx.ShapeType.rect, {
            x: 0, y: 5.15, w: 13.333, h: 2.35,
            fill: { color: '000000', transparency: 45 },
            line: { color: '000000', width: 0 }
          });
        }
      }
      if (spec.title) {
        addText(slide, spec.title, {
          x: 0.95, y: 5.55, w: 11.4, h: 0.9,
          fontSize: fitSize(spec.title, [40, 34, 28], [16, 24]),
          bold: true, color: bleed ? 'FFFFFF' : theme.fg
        });
      }
      if (spec.subtitle) {
        addText(slide, spec.subtitle, {
          x: 0.95, y: 6.45, w: 11.4, h: 0.4,
          fontSize: 14, color: bleed ? 'E5E9F5' : theme.muted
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

  function hexToRgb(hex) {
    const value = String(hex || '').replace('#', '').toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(value)) return [11, 16, 32];
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  }

  function rgbToHex(rgb) {
    return rgb.map(function (value) {
      return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }

  function mixHex(first, second, ratio) {
    const a = hexToRgb(first);
    const b = hexToRgb(second);
    return rgbToHex(a.map(function (value, index) { return value * (1 - ratio) + b[index] * ratio; }));
  }

  function relativeLuminance(hex) {
    const channels = hexToRgb(hex).map(function (value) {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  /** 自定义配色：根据背景明暗自动挑可读的文字色。 */
  function buildCustomPalette(bg, accent) {
    const background = String(bg || '0B1020').replace('#', '').toUpperCase();
    const highlight = String(accent || '5B8CFF').replace('#', '').toUpperCase();
    const light = relativeLuminance(background) > 0.45;
    return {
      bg: background,
      fg: light ? '1F2328' : 'F5F7FF',
      muted: light ? '6B7280' : '9AA4C0',
      accent: highlight,
      accentSoft: mixHex(background, highlight, 0.18),
      label: '自定义'
    };
  }

  /** 自动配色：扫描整份大纲的关键词，按命中权重选主题色。 */
  function buildAutoPalette(topic, outline) {
    const deck = Array.isArray(outline) ? outline : [];
    let best = null;
    let bestScore = 0;

    DECOR_RECIPES.forEach(function (recipe) {
      let score = 0;
      if (recipe.test.test(String(topic || ''))) score += 3;
      deck.forEach(function (slide) {
        if (recipe.test.test(String(slide.title || ''))) score += 2;
        const body = []
          .concat(slide.bullets || [], slide.left || [], slide.right || [], slide.headers || [])
          .concat((slide.rows || []).reduce(function (all, row) { return all.concat(row || []); }, []))
          .concat((slide.stats || []).reduce(function (all, item) { return all.concat(item || []); }, []))
          .concat([slide.quote || '', slide.subtitle || '']);
        if (recipe.test.test(body.join(' '))) score += 1;
      });
      if (score > bestScore) {
        bestScore = score;
        best = recipe;
      }
    });

    const accent = best ? best.accent : '5B8CFF';
    return {
      bg: mixHex('0B1020', accent, 0.10),
      fg: 'F5F7FF',
      muted: '9AA4C0',
      accent: accent,
      accentSoft: best ? best.soft : '1B2544',
      label: best ? best.label + (deck.length ? ' · 整份大纲' : '') : '通用'
    };
  }

  function resolvePalette(config) {
    const palette = config.palette;
    if (palette && /^[0-9A-F]{6}$/i.test(palette.bg || '') && /^[0-9A-F]{6}$/i.test(palette.accent || '')) {
      return {
        bg: palette.bg,
        fg: palette.fg || 'F5F7FF',
        muted: palette.muted || '9AA4C0',
        accent: palette.accent,
        accentSoft: palette.accentSoft || palette.accent
      };
    }
    return THEMES[config.theme] || THEMES.midnight;
  }

  /** 图片摆放：比版位小的图按原始像素尺寸居中，绝不放大成马赛克。 */
  function placeImage(spec, box) {
    const sourceW = Number(spec.imageW) || 0;
    const sourceH = Number(spec.imageH) || 0;
    if (!sourceW || !sourceH) {
      return { x: box.x, y: box.y, w: box.w, h: box.h, cover: true };
    }
    const nativeW = sourceW / 96;
    const nativeH = sourceH / 96;
    if (Math.max(box.w / nativeW, box.h / nativeH) <= 1) {
      return { x: box.x, y: box.y, w: box.w, h: box.h, cover: true };
    }
    const scale = Math.min(1, box.w / nativeW, box.h / nativeH);
    const w = nativeW * scale;
    const h = nativeH * scale;
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w: w, h: h, cover: false };
  }

  function drawMotif(pptx, slide, motif, accent) {
    const stroke = { color: accent, width: 1, transparency: 72 };
    const faint = { color: accent, transparency: 93 };
    const none = { color: accent, transparency: 100 };
    const bar = function (x, y, w, h, transparency, rotate) {
      slide.addShape(pptx.ShapeType.rect, {
        x: x, y: y, w: w, h: h, rotate: rotate || 0,
        fill: { color: accent, transparency: transparency },
        line: { color: accent, width: 0 }
      });
    };
    const limb = function (x, y, w, h, rotate, opacity) {
      slide.addShape(pptx.ShapeType.rect, {
        x: x, y: y, w: w, h: h, rotate: rotate,
        fill: { color: accent, transparency: opacity },
        line: { color: accent, width: 0 }
      });
    };
    // 跑动人影：头 + 躯干 + 四肢，全部用旋转矩形拼出来
    const runner = function (x, y, scale, opacity) {
      const s = scale;
      slide.addShape(pptx.ShapeType.ellipse, {
        x: x + 0.34 * s, y: y, w: 0.2 * s, h: 0.2 * s,
        fill: { color: accent, transparency: opacity },
        line: { color: accent, width: 0 }
      });
      limb(x + 0.28 * s, y + 0.2 * s, 0.14 * s, 0.5 * s, 18, opacity);
      limb(x + 0.34 * s, y + 0.24 * s, 0.34 * s, 0.08 * s, -22, opacity);
      limb(x + 0.02 * s, y + 0.28 * s, 0.3 * s, 0.08 * s, 32, opacity);
      limb(x + 0.3 * s, y + 0.62 * s, 0.4 * s, 0.09 * s, 55, opacity);
      limb(x + 0.14 * s, y + 0.66 * s, 0.36 * s, 0.09 * s, -32, opacity);
    };
    const ring = function (x, y, size, opacity) {
      slide.addShape(pptx.ShapeType.ellipse, {
        x: x, y: y, w: size, h: size,
        fill: none,
        line: { color: accent, width: 1, transparency: opacity }
      });
    };

    if (motif === 'track') {
      // 跑道分道线，右下角斜向铺开
      for (let index = 0; index < 6; index += 1) {
        bar(9.0, 4.75 + index * 0.4, 4.3, 0.035, 92, -7);
      }
      // 起跑器：底座 + 两块踏板
      limb(11.25, 6.02, 0.7, 0.1, -14, 76);
      limb(11.45, 5.72, 0.52, 0.09, -14, 76);
      limb(11.72, 6.12, 0.16, 0.44, 0, 82);
      // 跑动的人影
      runner(9.6, 3.6, 1.7, 86);
      return;
    }

    if (motif === 'football') {
      for (let index = 0; index < 3; index += 1) bar(12.55 + index * 0.26, 0, 0.12, 7.5, 94);
      ring(9.7, 1.9, 3.3, 82);
      ring(10.5, 2.7, 1.7, 68);
      // 黑白足球：白球 + 黑边 + 三个黑块
      slide.addShape(pptx.ShapeType.ellipse, {
        x: 11.2, y: 5.55, w: 0.62, h: 0.62,
        fill: { color: 'FFFFFF', transparency: 6 },
        line: { color: '141414', width: 1.5 }
      });
      [[0.2, 0.12], [0.34, 0.3], [0.18, 0.36]].forEach(function (dot) {
        slide.addShape(pptx.ShapeType.ellipse, {
          x: 11.2 + dot[0] * 0.62, y: 5.55 + dot[1] * 0.62,
          w: 0.12, h: 0.12,
          fill: { color: '141414', transparency: 0 },
          line: { color: '141414', width: 0 }
        });
      });
      return;
    }

    if (motif === 'court') {
      ring(10.6, 4.2, 2.4, 78);
      ring(9.8, 3.4, 4.0, 88);
      return;
    }

    if (motif === 'chart') {
      [0.9, 1.5, 1.1, 1.9, 1.4].forEach(function (height, index) {
        bar(10.2 + index * 0.55, 6.2 - height, 0.36, height, 86);
      });
      return;
    }

    if (motif === 'pulse') {
      [2.2, 1.3, 2.8, 1.7].forEach(function (width, index) {
        bar(13.1 - width, 2.2 + index * 0.55, width, 0.05, 84);
      });
      return;
    }

    if (motif === 'circle') {
      ring(10.1, 1.7, 2.9, 84);
      ring(10.8, 2.4, 1.5, 72);
      return;
    }

    if (motif === 'leaf') {
      slide.addShape(pptx.ShapeType.ellipse, { x: 10.2, y: 4.6, w: 1.7, h: 1.0, fill: faint, line: none });
      slide.addShape(pptx.ShapeType.ellipse, { x: 11.0, y: 4.0, w: 1.5, h: 0.9, fill: faint, line: none });
      slide.addShape(pptx.ShapeType.ellipse, { x: 11.6, y: 4.9, w: 1.2, h: 0.8, fill: faint, line: none });
      return;
    }

    if (motif === 'wave') {
      [2.4, 3.0, 2.6].forEach(function (width, index) {
        bar(13.1 - width, 2.4 + index * 0.6, width, 0.05, 84);
      });
      return;
    }

    for (let index = 0; index < 4; index += 1) {
      slide.addShape(pptx.ShapeType.line, {
        x: 10.4, y: 1.8 + index * 0.5, w: 2.4, h: 0,
        line: { color: accent, width: 1, transparency: 88 }
      });
      slide.addShape(pptx.ShapeType.line, {
        x: 10.9 + index * 0.5, y: 1.4, w: 0, h: 2.1,
        line: { color: accent, width: 1, transparency: 88 }
      });
    }
  }

  /** 应用页面美化：只换强调色并加主题装饰，不改原文案。 */
  function decorate(pptx, slide, spec, theme) {
    const decor = spec.decor;
    if (!decor) return theme;
    const accent = decor.accent || theme.accent;
    const palette = Object.assign({}, theme, {
      accent: accent,
      accentSoft: decor.soft || theme.accentSoft
    });

    drawMotif(pptx, slide, decor.motif || 'grid', accent);
    return palette;
  }

  function renderCanvasElements(pptx, slide, spec, theme) {
    spec.canvas.forEach(function (element) {
      const x = 13.333 * (element.x || 0) / 100;
      const y = 7.5 * (element.y || 0) / 100;
      const w = 13.333 * (element.w || 10) / 100;
      const h = 7.5 * (element.h || 10) / 100;

      if (element.type === 'image' && element.src) {
        slide.addImage({
          data: element.src, x: x, y: y, w: w, h: h,
          sizing: { type: 'cover', w: w, h: h }
        });
        return;
      }

      const color = element.color === 'accent' ? theme.accent
        : element.color === 'muted' ? theme.muted : theme.fg;
      addText(slide, element.text || '', {
        x: x, y: y, w: w, h: h,
        fontSize: element.size || 20,
        bold: !!element.bold,
        color: color,
        valign: 'top'
      });
    });
  }

  function createPresentation(PptxGenJS, config) {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'AI PPT Studio';
    pptx.title = config.topic;

    const theme = resolvePalette(config);
    const slides = (config.outline && config.outline.length) ? config.outline : buildDeck(config);

    slides.forEach(function (spec, index) {
      const slide = pptx.addSlide();
      slide.background = { color: theme.bg };
      const palette = decorate(pptx, slide, spec, theme);
      const render = RENDERERS[spec.layout] || RENDERERS.bullets;
      if (spec.canvas && spec.canvas.length) {
        renderCanvasElements(pptx, slide, spec, palette);
      } else {
        render(pptx, slide, spec, palette, index + 1);
      }
      addFooter(pptx, slide, palette, index + 1, config.topic, index > 0, config);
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
    analyzeDecor: analyzeDecor,
    buildAutoPalette: buildAutoPalette,
    buildCustomPalette: buildCustomPalette,
    createPresentation: createPresentation,
    generate: generate
  };
});
