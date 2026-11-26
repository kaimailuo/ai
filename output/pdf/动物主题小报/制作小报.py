"""生成中文使用说明及两份 A4 英语作业小报。"""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from pypdf import PdfReader

目录 = Path(__file__).resolve().parent
宽, 高 = A4
pdfmetrics.registerFont(TTFont('书写', '/System/Library/Fonts/Supplemental/Comic Sans MS.ttf'))
pdfmetrics.registerFont(TTFont('中文', '/Users/kaimailuo/Library/Fonts/懒设计字由公益体.ttf'))
句子 = [
    'I like pandas.',
    'They are black and white.',
    'They have big bodies.',
    'They have small ears.',
    'They have short tails.',
    'They like bamboo.',
    'They are cute.',
]
译文 = ['我喜欢熊猫。', '它们是黑白相间的。', '它们有大大的身体。', '它们有小小的耳朵。', '它们有短短的尾巴。', '它们喜欢竹子。', '它们很可爱。']

def 四线格(c, x, 基线距顶, 长度, 字号, 文本='', 居中=False, 颜色='#263D32'):
    # 第三线为基线，第二线对齐小写字母主体高度，第四线容纳下伸字母。
    间距 = 字号 * .54
    基线 = 高 - 基线距顶
    for i, 偏移 in enumerate([2 * 间距, 间距, 0, -间距]):
        c.setStrokeColor(HexColor('#ADBFBA' if i != 2 else '#CF9E96'))
        c.setLineWidth(.48 if i != 2 else .65)
        c.line(x, 基线 + 偏移, x + 长度, 基线 + 偏移)
    if 文本:
        c.setFont('书写', 字号)
        c.setFillColor(HexColor(颜色))
        文本宽 = pdfmetrics.stringWidth(文本, '书写', 字号)
        assert 文本宽 <= 长度 - 12
        起点 = x + (长度 - 文本宽) / 2 if 居中 else x + 12
        c.drawString(起点, 基线, 文本)

def 制作(文件名, 手写=False):
    c = canvas.Canvas(str(目录 / 文件名), pagesize=A4)
    c.setTitle('We love animals — 熊猫主题英语小报' + ('（手写版）' if 手写 else '（完成版）'))
    c.setAuthor('校园动物主题小报')
    c.setFillColor(HexColor('#F1F6E9'))
    c.roundRect(17, 17, 宽-34, 高-34, 20, stroke=0, fill=1)
    c.setFillColor(HexColor('#FFFFFF'))
    c.roundRect(25, 25, 宽-50, 高-50, 15, stroke=0, fill=1)
    c.setStrokeColor(HexColor('#7E9C71'))
    c.setLineWidth(1)
    c.roundRect(17, 17, 宽-34, 高-34, 20, stroke=1, fill=0)
    四线格(c, 65, 85, 宽-130, 35, 'We love animals', True, '#2F614A')
    四线格(c, 132, 137, 宽-264, 22, 'I like pandas', True, '#263D32')
    c.drawImage(str(目录 / '熊猫插画.png'), 44, 高-397, width=宽-88, height=231,
                preserveAspectRatio=True, anchor='c', mask='auto')
    for i, 句 in enumerate(句子):
        四线格(c, 65, 437 + i * 43, 宽-130, 22, '' if 手写 else 句)
    c.setStrokeColor(HexColor('#DEE7D6'))
    c.setLineWidth(.8)
    c.line(65, 高-741, 宽-65, 高-741)
    c.setFont('中文', 14)
    c.setFillColor(HexColor('#3E5945'))
    c.drawString(65, 高-781, '班级：')
    c.drawString(321, 高-781, '姓名：')
    c.setStrokeColor(HexColor('#7E9C71'))
    c.line(111, 高-784, 265, 高-784)
    c.line(367, 高-784, 530, 高-784)
    c.save()
    reader = PdfReader(str(目录 / 文件名))
    assert len(reader.pages) == 1
    文本 = reader.pages[0].extract_text()
    assert 'We love animals' in 文本
    assert 'I like pandas' in 文本
    if not 手写:
        for 句 in 句子:
            assert 句 in 文本

制作('We-love-animals-完成版.pdf')
制作('We-love-animals-手写版.pdf', True)
说明 = '''# “We love animals”熊猫主题作业

已选择“重点介绍一种动物”，制作成 A4 竖版。

- 完成版：可作为抄写范本，或按老师允许的方式使用。
- 手写版：打印后，在七行四线格内按下方顺序写入英文；班级、姓名在页底填写。
- 打印建议：A4、竖向、实际大小或 100%，彩色效果更好。
- 未提供课本 P33 的具体内容，正文采用常见的小学英语动物描述句式。

## 英文与中文释义

主题：We love animals（我们爱动物）

副标题：I like pandas（我喜欢熊猫）

'''
for 句, 译 in zip(句子, 译文):
    说明 += f'- {句} {译}\n'
说明 += '''
## 书写提醒

从大写字母开始，句末写句号。单词之间留出一个小写字母左右的空隙。
四线格的第三条线是基线；小写字母主体放在中间一格，b、d、h、l 等向上伸，g、p、y 等向下伸。

## 插画制作

插画使用内置 image_gen 绘图工具生成。提示词如下（工具原文）：

'''
(目录 / '使用说明.md').write_text(说明 + (目录 / '插画提示词.txt').read_text(encoding='utf-8'), encoding='utf-8')
print('两份 PDF 已生成，单页尺寸和英文内容检查通过。')
