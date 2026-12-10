"""离线大纲生成：无 API Key / 断网时的降级路径。

只保证「结构完整、可运行、可交付」，不追求文案质量。
真正的内容质量由在线 LLM Provider 负责，这条路径用于：
- 首次跑通链路
- 单元测试
- 演示与离线环境
"""

from __future__ import annotations

from ..models import DeckSpec, Layout, SlideSpec

# 内容页模板池：标题 -> 要点模板（{topic} 会被替换为主题名）
_TEMPLATES: dict[str, list[str]] = {
    "背景与问题": [
        "为什么现在要关注「{topic}」",
        "当前做法的主要痛点",
        "不做会付出的代价",
        "本次要解决的边界",
    ],
    "核心思路": [
        "用一句话定义目标",
        "关键假设与前提条件",
        "整体解决路径",
        "与传统方案的本质差异",
    ],
    "关键能力": [
        "能力一：内容结构化",
        "能力二：版式自动化",
        "能力三：风格一致性",
        "能力四：可编辑交付",
    ],
    "落地路径": [
        "阶段一：最小闭环验证",
        "阶段二：模板与主题扩充",
        "阶段三：接入真实业务数据",
    ],
    "衡量指标": [
        "产出效率：从想法到成稿的耗时",
        "质量：返工率与人工修改量",
        "覆盖度：可复用版式数量",
    ],
    "风险与应对": [
        "模型幻觉：结构约束 + 人工复核兜底",
        "版式溢出：文本长度上限 + 自动缩排",
        "依赖不可用：离线生成降级",
    ],
    "下一步": [
        "确定首批试用场景",
        "沉淀 3 套主题模板",
        "建立质量评估清单",
    ],
    "目标用户": [
        "谁最需要这套方案",
        "他们的典型使用场景",
        "他们现在怎么解决",
        "他们最在意什么",
    ],
    "方案对比": [
        "传统方式：全人工排版",
        "半自动：模板加手工调整",
        "本方案：结构化输入直接生成",
        "差异总结：省在哪一步",
    ],
    "实施步骤": [
        "第一步：确定输入格式",
        "第二步：搭通生成链路",
        "第三步：接入真实内容试跑",
        "第四步：建立验收标准",
    ],
}

_TITLE_ORDER = list(_TEMPLATES.keys())

# 项目符号页连续出现时插入的对比页，保证版式节奏
_COLUMN_FILLERS: list[dict] = [
    {
        "title": "短期与长期",
        "left_title": "短期",
        "left": ["先跑通生成闭环", "用离线模式验证结构", "收集真实反馈"],
        "right_title": "长期",
        "right": ["沉淀品牌模板", "接入在线模型", "形成可复用资产"],
        "notes": "先讲短期怎么落地，再讲长期价值。",
    },
    {
        "title": "收益与成本",
        "left_title": "收益",
        "left": ["成稿时间下降", "风格统一", "模板可复用"],
        "right_title": "成本",
        "right": ["模板建设的一次投入", "内容审核的人力", "模型调用费用"],
        "notes": "主动讲成本，比只讲收益更可信。",
    },
    {
        "title": "做与不做",
        "left_title": "继续人工",
        "left": ["每份稿子从头排版", "风格随人波动", "经验难以沉淀"],
        "right_title": "采用方案",
        "right": ["结构化输入直接出稿", "主题与版式统一", "模板持续复用"],
        "notes": "用对比收束，把选择摆到听众面前。",
    },
]


class OfflineProvider:
    name = "offline"

    def generate(self, topic: str, slide_count: int = 8, audience: str = "") -> DeckSpec:
        topic = (topic or "").strip() or "未命名主题"
        count = max(4, min(int(slide_count or 8), 20))
        # 8 页及以上插入一页章节过渡，形成视觉节奏；页数太小时省略
        use_divider = count >= 6
        fixed_pages = 4 if use_divider else 3  # 标题 + 目录 + (过渡) + 结束
        content_count = max(1, count - fixed_pages)

        sections: list[SlideSpec] = []

        # 1) 背景页
        sections.append(self._bullets("背景与问题", topic))

        # 2) 双栏：现状 vs 目标
        if len(sections) < content_count:
            sections.append(
                SlideSpec(
                    layout=Layout.TWO_COLUMN,
                    title="现状与目标",
                    left_title="现状",
                    left=["人工排版耗时", "风格不统一", "复用成本高"],
                    right_title="目标",
                    right=["结构化输入一键成稿", "主题与版式统一", "模板沉淀可复用"],
                    notes="先讲现状的痛，再给目标，形成对比。",
                )
            )

        # 3) 关键数字：大数字 + 说明，避免连续项目符号
        if len(sections) < content_count:
            sections.append(
                SlideSpec(
                    layout=Layout.KPI,
                    title="关键指标",
                    subtitle="以下为目标值，汇报前替换为真实数据",
                    stats=[
                        ("3×", "目标：成稿提速"),
                        ("−60%", "目标：人工返工下降"),
                        ("10", "可复用版式"),
                    ],
                    notes="先念数字，再解释口径，避免听众自己猜。",
                )
            )

        # 4) 表格：里程碑
        if len(sections) < content_count:
            sections.append(
                SlideSpec(
                    layout=Layout.TABLE,
                    title="里程碑规划",
                    table_headers=["阶段", "时间", "关键动作", "产出", "负责人"],
                    table_rows=[
                        ["阶段一", "第 1–2 周", "最小闭环", "可运行脚本", "生成工程师"],
                        ["阶段二", "第 3–5 周", "模板扩充", "3 套主题与版式", "架构师"],
                        ["阶段三", "第 6–8 周", "业务接入", "真实场景试点", "验收工程师"],
                    ],
                    notes="时间与负责人为占位，汇报前需替换为真实排期。",
                )
            )

        # 5) 引用页
        if len(sections) < content_count:
            sections.append(
                SlideSpec(
                    layout=Layout.QUOTE,
                    title="设计原则",
                    quote="把重复的排版交给机器，把判断和表达留给人。",
                    quote_by="— 本项目的设计原则",
                )
            )

        # 6) 其余内容页：按模板池取未用过的标题，并控制版式节奏
        used_titles = {section.title for section in sections}
        repeat_index = 0
        column_index = 0
        bullet_streak = 1 if sections and sections[-1].layout is Layout.BULLETS else 0

        while len(sections) < content_count:
            if bullet_streak >= 2 and column_index < len(_COLUMN_FILLERS):
                filler = _COLUMN_FILLERS[column_index]
                column_index += 1
                sections.append(SlideSpec(layout=Layout.TWO_COLUMN, **filler))
                used_titles.add(filler["title"])
                bullet_streak = 0
                continue

            if bullet_streak >= 2:
                # 对比页用完后用章节页打断连续版式
                sections.append(
                    SlideSpec(
                        layout=Layout.SECTION,
                        title="02  进一步展开",
                        subtitle="补充视角与落地细节",
                        notes="过渡页：换口气，进入下一组内容。",
                    )
                )
                bullet_streak = 0
                continue

            base = next((name for name in _TITLE_ORDER if name not in used_titles), None)
            if base is None:
                # 模板池耗尽：加序号，同时改文案，避免出现整页重复
                repeat = 2
                base = _TITLE_ORDER[repeat_index % len(_TITLE_ORDER)]
                title = f"{base}（{repeat}）"
                while title in used_titles:
                    repeat += 1
                    title = f"{base}（{repeat}）"
                sections.append(self._extended(base, topic, title, repeat))
                used_titles.add(title)
                repeat_index += 1
                bullet_streak += 1
                continue

            sections.append(self._bullets(base, topic, title=base))
            used_titles.add(base)
            bullet_streak += 1

        slides = [
            SlideSpec(
                layout=Layout.TITLE,
                title=topic,
                subtitle=self._subtitle(audience),
                notes="开场：一句话说明主题与听众收益。",
            ),
            SlideSpec(layout=Layout.BULLETS, title="目录", bullets=[]),
        ]
        if use_divider:
            slides.append(
                SlideSpec(
                    layout=Layout.SECTION,
                    title="01  从问题到方案",
                    subtitle="先看现状与痛点，再给路径与里程碑",
                    notes="过渡页：一句话交代接下来讲什么。",
                )
            )
        slides.extend(sections)
        slides.append(
            SlideSpec(
                layout=Layout.CLOSING,
                title="谢谢",
                subtitle="欢迎交流与指正",
            )
        )

        # 截断到目标页数（保留首尾）
        if len(slides) > count:
            slides = slides[: count - 1] + [slides[-1]]

        # 用最终页序重建目录：标题后带真实页码，保证每一项都能在正文定位
        slides[1] = SlideSpec(
            layout=Layout.BULLETS,
            title="目录",
            bullets=[
                f"{slide.title}    ·    第 {position} 页"
                for position, slide in enumerate(slides[2:-1], start=3)
                if slide.layout is not Layout.SECTION
            ],
            notes="按页码顺序讲，每部分控制在 2 分钟内。",
        )

        return DeckSpec(
            title=topic,
            subtitle=self._subtitle(audience),
            slides=slides,
        )

    @staticmethod
    def _bullets(template_key: str, topic: str, title: str | None = None) -> SlideSpec:
        bullets = [point.format(topic=topic) for point in _TEMPLATES[template_key]]
        return SlideSpec(
            layout=Layout.BULLETS,
            title=title or template_key,
            bullets=bullets,
            notes=f"围绕「{template_key}」展开，控制在 90 秒内。",
        )

    @staticmethod
    def _extended(template_key: str, topic: str, title: str, repeat: int) -> SlideSpec:
        """模板池耗尽后的补充页：标题带序号，文案也必须有差异，禁止整页重复。"""
        bullets = [
            f"{point.format(topic=topic)}（补充视角 {repeat}）"
            for point in _TEMPLATES[template_key]
        ]
        return SlideSpec(
            layout=Layout.BULLETS,
            title=title,
            bullets=bullets,
            notes=f"围绕「{template_key}」的补充视角，控制在 60 秒内。",
        )

    @staticmethod
    def _subtitle(audience: str) -> str:
        """标题页副标题：必须说清受众与收益，禁止占位文案。"""
        listener = f"面向{audience}" if audience else "面向通用听众"
        return f"{listener}：讲清关键判断、取舍与下一步"
