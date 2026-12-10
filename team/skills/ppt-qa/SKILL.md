---
name: ppt-qa
description: 验收 AI 生成的 PPTX，检查页数、可编辑性、文字溢出、主题一致性与演讲备注。当用户要检查出片质量、做回归验证或定位版式问题时使用。不用于设计新版式或编写生成代码。
---

# 出片质量验收

## 自动检查

```powershell
cd e:\ppt\ai-ppt-studio
python -m unittest discover -s tests -v
python -c "from pptx import Presentation; p=Presentation('output/demo.pptx'); print('slides:', len(p.slides)); print('size:', __import__('os').path.getsize('output/demo.pptx'))"
```

必须全部通过：

- 测试 3/3 通过，无 skip；
- 文件可被 `python-pptx` 重新打开（证明 OOXML 结构合法）；
- 页数与 pipeline 返回值一致；
- 文件大小大于 5 KB（空文件或渲染失败会明显偏小）。

## 以找 bug 为目标

- 第一版几乎不可能没问题；如果第一遍没发现问题，说明看得不够细。
- 至少完成一轮「发现问题 → 修复 → 重新检查」才允许说通过。
- 检查顺序：占位文案 → 结构（目录 / 页型 / 重复） → 排版（溢出 / 对比 / 字号） → 内容逻辑。

## 占位文案扫描

```powershell
python -c "
import re
from pptx import Presentation
pattern = re.compile(r'(?i)(xxxx|lorem|ipsum|TODO|占位|示例文本)')
p = Presentation('output/demo.pptx')
for i, s in enumerate(p.slides, 1):
    for sh in s.shapes:
        if sh.has_text_frame and pattern.search(sh.text_frame.text):
            print('第', i, '页:', sh.text_frame.text.strip())
"
```

有输出就不允许放行。

## 版式与排版检查

- 不允许连续三页同一版式；
- 正文、说明、图注不得加粗；
- 标题不得压到正文，长标题应自动降字号；
- 页码徽章只显示当前页，封面不显示；
- 标题下方不应出现装饰横线。

## 人工检查清单

1. 文字溢出：标题是否超过两行、正文是否压到页脚、表格单元格是否换行过多。
2. 对比度：深色主题正文与背景是否清晰，表格表头文字是否可读。
3. 一致性：页脚页码连续、主题色统一、字号阶梯未跳级。
4. 内容逻辑：目录页标题与正文各页标题一致，首尾版式正确（title / closing）。
5. 备注：每页 `notes` 是否存在，是否为可执行提示而非空话。
6. 可编辑性：所有文字为文本框或表格，不是图片；字体为微软雅黑。

## 问题报告格式

```
[严重度] 页码 - 位置 - 现象 - 期望 - 涉及文件/函数
```

严重度定义：

- P0：文件打不开、页数错误、渲染抛异常；
- P1：文字溢出、对比度不足、内容错位；
- P2：字号不统一、备注缺失、页脚异常。

## 边界

- 不修改渲染代码，问题交给 `ppt-deck-engineer`。
- 不评价文案好坏，只评价结构、版式与可交付性。
- 视觉设计层面的建议交给 `ppt-architect`。
