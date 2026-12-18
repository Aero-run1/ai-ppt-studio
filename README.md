# AI PPT Studio

一句话主题进，可编辑 `.pptx` 出。当前是一个**最小可运行内核**：链路完整、分层清晰、可扩展，内容质量由接入的 LLM 决定。

## 源码仓库

- 仓库地址：https://github.com/Aero-run1/ai-ppt-studio
- 克隆：`git clone https://github.com/Aero-run1/ai-ppt-studio.git`
- GitHub Pages 镜像：https://aero-run1.github.io/ai-ppt-studio/
- 参与方式：fork 后改代码并提 PR，或直接开 Issue 说明要修改的点。

## 快速开始

```powershell
# 解压后进入项目目录（路径按你的实际位置调整）
cd ai-ppt-studio

# 1) 安装依赖（已安装可跳过）
python -m pip install python-pptx

# 2) 无 Key 也能跑：离线规则生成，验证整条链路
python -m ai_ppt.cli --topic "AI 自动化制作 PPT" --out output/demo.pptx --slides 8 --provider offline

# 3) 接入在线模型（任意 OpenAI 兼容接口，如 DeepSeek / 通义 / 智谱）
$env:AI_PPT_API_KEY="sk-xxx"
$env:AI_PPT_BASE_URL="https://api.deepseek.com/v1"
$env:AI_PPT_MODEL="deepseek-chat"
python -m ai_ppt.cli --topic "AI 自动化制作 PPT" --out output/demo.pptx --slides 10

# 4) 换主题
python -m ai_ppt.cli --topic "季度复盘" --theme paper --out output/review.pptx

# 5) 本地网页版（浏览器打开 http://127.0.0.1:8000）
python -m ai_ppt.web --port 8000

# 6) 跑测试
python -m unittest discover -s tests -v
```

生成的 `output/demo.pptx` 可直接用 PowerPoint / WPS / Keynote 打开，文字、表格均为原生对象，可继续编辑。

## 公网版（纯前端）

`static-site/` 是纯浏览器版本：生成逻辑由 PptxGenJS 在本地完成，不需要 Python 后端，可直接部署为静态站点。

- 线上地址：https://37ovd40v7poz8x7tafh.traesite.cn
- 本地预览：`python -m http.server 8080 --directory static-site`
- 新流程：主题 → 逐页大纲（可逐页改标题与要点）→ 出片；侧栏 8 个入口均可操作
- 当前未接入：Claude / GPT / Gemini、AI 生图、充值；AI配图支持本地上传并插入指定页
- AI配图（同主题美化）：按页面关键词匹配配色与装饰，例如「足球」→ 草坪绿、黑白足球与球场线条；「田径」→ 跑道线、起跑器与跑动人影；不改原文案
- 自动配色：扫描整份大纲统计主题关键词（标题权重更高），命中最多的一类决定配色；也可切换为自定义背景色与强调色
- 界面背景：跟随主题 / 纯色 / 图片，只影响软件界面，不写入导出的 PPT
- 草稿保存：编辑到一半点「保存草稿」，关掉浏览器后第二天打开自动恢复（含大纲、配图、上次生成的 PPT）
- 导入已有 PPT：选择 .pptx，提取每页文字与配图为可编辑大纲，按当前配色重排；原文件可下载留底
- 页面配图：导入时保留每页原图，大纲缩略图与重新生成的页面都会带上（有图的内容页自动改为左文右图）
- 图片保真：上传与导入时记录图片原始像素尺寸，小图按原尺寸居中摆放，不放大成马赛克；只有大图才裁切铺满版位
- 画布编辑：每页可打开画布，拖动文字和图片、缩放、直接改字，位置会写回生成结果
- 修改边界：导入后默认「只改文字、不动图片」，锁定页数、顺序、配图与美化，防止 AI 自行改图或加图
- 改生成逻辑：`static-site/generator.js`；改页面：`static-site/index.html`；改交互：`static-site/ui.js`
- 页面在浏览器内生成，内容不上传；生成引擎 PptxGenJS（MIT）

## 代码协作（GitHub）

本地仓库已初始化并完成首次提交，远程仓库需要登录后创建：

```powershell
winget install --id GitHub.cli -e
gh auth login
gh repo create ai-ppt-studio --public --source . --push
gh api -X POST repos/{owner}/{repo}/pages -f build_type=workflow
```

协作流程：他人 fork → 建分支 → 提 PR → 维护者 review 合并 → GitHub Actions 自动把 `static-site/` 发布到 GitHub Pages。合并即上线，无需手动部署。

- 协作规范见 `CONTRIBUTING.md`
- PR 模板见 `.github/pull_request_template.md`
- 自动部署流水线见 `.github/workflows/deploy-pages.yml`

## 目录结构

```
ai-ppt-studio/
├── ai_ppt/
│   ├── models.py          # 领域契约：DeckSpec / SlideSpec（各层唯一交换格式）
│   ├── theme.py           # 主题 Token：颜色、字体
│   ├── outline.py         # 编排：在线优先 + 离线降级
│   ├── pipeline.py        # topic → DeckSpec → pptx
│   ├── cli.py             # 命令行入口
│   ├── llm/
│   │   ├── base.py        # Provider 协议 + LLMError
│   │   ├── openai_compat.py  # OpenAI 兼容接口（仅标准库）
│   │   └── offline.py     # 离线规则生成（降级路径）
│   └── render/
│       └── pptx_renderer.py  # 唯一依赖 python-pptx 的渲染层
├── docs/
│   ├── 00-index.md            # 导航 + 二次开发指南
│   ├── tech-selection.md      # 技术选型结论
│   └── reverse-engineering/   # 6 个开源项目的架构逆向报告
├── team/
│   ├── README.md              # 团队章程与协作 SOP
│   ├── roles/                 # 角色职责说明书
│   └── skills/                # 可调用 Agent 技能包
├── tests/
├── examples/
└── output/
```

## 分层与数据流

```
topic/audience
     │
     ▼
 outline.build_deck ──► LLM Provider（失败自动降级）
     │                       │
     ▼                       ▼
 DeckSpec ◄────────── offline 规则生成
     │
     ▼
 render.render_pptx（Theme Token + Layout 注册表）
     │
     ▼
 output/*.pptx
```

关键约束：

1. **契约唯一**：层与层之间只传 `DeckSpec`，不传 dict、不传业务对象。
2. **渲染隔离**：只有 `render/` 依赖 python-pptx，换渲染后端（HTML/Marp）不用动上层。
3. **显式降级**：LLM 失败不抛给用户，降级为离线大纲，并在返回值里标注 `provider=offline(fallback)`。
4. **边界收敛**：LLM 返回的非法布局、缺失字段在 `models.py` 一次性兜住。

## 如何扩展

### 新增一种版式

1. `models.py` 的 `Layout` 加枚举值；
2. `render/pptx_renderer.py` 写 `_layout_xxx(slide, spec, theme, page, total, deck)`；
3. 注册到 `_LAYOUTS`；
4. LLM 提示词里的 `layout` 可选值同步加上。

### 新增主题

在 `theme.py` 的 `THEMES` 加一个 `Theme`，CLI 的 `--theme` 选项同步。

### 换内容生成方式

实现 `llm/base.py` 的 `OutlineProvider.generate()`，在 `llm/__init__.py` 的 `get_provider` 注册。

### 接 Web 服务

直接调用 `pipeline.run()`，返回 dict 可序列化为接口响应；渲染层无状态，可安全并发。

## 已知边界

- 离线模式只保证结构合理，文案是模板化的，不适合直接对外交付；
- 目前只有 8 种版式，图片、图表、图标尚未支持；
- 中文字体依赖系统安装的微软雅黑，跨平台需在 `theme.py` 调整。

## 许可证与来源说明

本项目为原创实现。`docs/reverse-engineering/` 下的报告是对 MIT 许可开源项目的架构阅读笔记，只提炼设计思路，不复制其源码。已刻意排除 AGPL-3 的 PPTist。
