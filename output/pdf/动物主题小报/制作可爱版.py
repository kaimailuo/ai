"""将熊猫英语小报制作成彩色贴纸手账风，保留四线格。"""
from pathlib import Path
from math import sin, cos, pi
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from pypdf import PdfReader

目录 = Path(__file__).resolve().parent
宽, 高 = landscape(A4)
pdfmetrics.registerFont(TTFont('书写', '/System/Library/Fonts/Supplemental/Comic Sans MS.ttf'))
pdfmetrics.registerFont(TTFont('中文', '/Users/kaimailuo/Library/Fonts/懒设计字由公益体.ttf'))

def 色(c, 颜色):
    c.setFillColor(HexColor(颜色))

def 心(c, x, y, 大小, 颜色):
    c.saveState()
    c.translate(x, y)
    c.scale(大小, 大小)
    p = c.beginPath()
    p.moveTo(0, -.6)
    p.curveTo(-1.3, .15, -.72, 1.1, 0, .48)
    p.curveTo(.72, 1.1, 1.3, .15, 0, -.6)
    色(c, 颜色)
    c.drawPath(p, fill=1, stroke=0)
    c.restoreState()

def 星(c, x, y, 大小, 颜色):
    p = c.beginPath()
    for i in range(10):
        角 = pi/2 + i*pi/5
        r = 大小 if i%2 == 0 else 大小*.47
        px, py = x + r*cos(角), y + r*sin(角)
        if i == 0: p.moveTo(px, py)
        else: p.lineTo(px, py)
    p.close()
    色(c, 颜色)
    c.drawPath(p, stroke=0, fill=1)

def 爪印(c, x, y, 比例=1, 角度=0, 颜色='#85A98C'):
    c.saveState()
    c.translate(x, y)
    c.rotate(角度)
    c.scale(比例, 比例)
    色(c, 颜色)
    c.ellipse(-7,-6,7,4,stroke=0,fill=1)
    for px, py, rx, ry in [(-9,6,3,4),(-3.5,10,2.7,4),(3.5,10,2.7,4),(9,6,3,4)]:
        c.ellipse(px-rx,py-ry,px+rx,py+ry,stroke=0,fill=1)
    c.restoreState()

def 四线(c, x, 基线, 长度, 文本='', 字号=17, 彩色=False, 居中=False):
    间距 = 字号*.54
    for i, 偏移 in enumerate([2*间距, 间距, 0, -间距]):
        c.setStrokeColor(HexColor('#C4D1C9' if i!=2 else '#DFAFA5'))
        c.setLineWidth(.45 if i!=2 else .65)
        c.line(x, 基线+偏移, x+长度, 基线+偏移)
    if not 文本: return
    c.setFont('书写', 字号)
    字宽 = pdfmetrics.stringWidth(文本, '书写', 字号)
    assert 字宽 <= 长度-8, (文本, 字宽, 长度)
    起点 = x+(长度-字宽)/2 if 居中 else x+4
    if 彩色:
        色表 = ['#3D745D','#3D745D','#3D745D','#D16D85','#D16D85','#D16D85','#D16D85','#3D745D','#3D745D','#3D745D','#3D745D','#3D745D','#3D745D','#3D745D','#3D745D']
        for i, 字 in enumerate(文本):
            色(c, 色表[i%len(色表)])
            c.drawString(起点, 基线, 字)
            起点 += pdfmetrics.stringWidth(字,'书写',字号)
    else:
        色(c, '#344C42')
        c.drawString(起点, 基线, 文本)

def 胶带(c, x, y, 颜色='#F7D579', 角度=0):
    c.saveState()
    c.translate(x, y)
    c.rotate(角度)
    c.setFillAlpha(.75)
    色(c, 颜色)
    p=c.beginPath()
    for i,(px,py) in enumerate([(-25,-7),(-28,-3),(-25,0),(-28,4),(-24,8),(25,8),(28,4),(25,0),(28,-4),(25,-7)]):
        if i==0:p.moveTo(px,py)
        else:p.lineTo(px,py)
    p.close()
    c.drawPath(p,stroke=0,fill=1)
    c.restoreState()

def 卡片(c,x,顶,w,h,角度,底色,句子,手写=False):
    c.saveState()
    c.translate(x,高-顶)
    c.rotate(角度)
    色(c,'#EAE5DA')
    c.roundRect(3,-h-4,w,h,19,stroke=0,fill=1)
    色(c,底色)
    c.roundRect(0,-h,w,h,19,stroke=0,fill=1)
    胶带(c,w*.47,0,'#F4D47A',-角度-6)
    for i,句 in enumerate(句子):
        四线(c,14,-50-i*49,w-28,'' if 手写 else 句)
    c.restoreState()

def 制作(文件名,手写=False):
    c=canvas.Canvas(str(目录/文件名),pagesize=(宽,高))
    c.setTitle('We love animals：熊猫贴纸手账小报'+('（手写版）' if 手写 else '（完成版）'))
    色(c,'#FFFCF4')
    c.rect(0,0,宽,高,stroke=0,fill=1)
    # 不规则的浅色纸角与手账小装饰。
    色(c,'#EAF3E0')
    c.circle(-12,高-15,112,stroke=0,fill=1)
    色(c,'#FBE7DD')
    c.circle(宽+18,2,121,stroke=0,fill=1)
    for x,y,r,col in [(104,高-125,3,'#E6C563'),(735,高-125,3,'#D6B3CC'),(27,高-342,3,'#A5C6B4'),(805,高-355,3,'#EAC570'),(215,60,3,'#DBBED6'),(621,74,3,'#C0D7AF'),(317,高-191,2.4,'#E7C66C'),(532,高-194,2.4,'#D6A9B7')]:
        色(c,col); c.circle(x,y,r,stroke=0,fill=1)
    for x,y,s,col in [(105,高-56,14,'#F0CC6D'),(722,高-55,12,'#F0CC6D'),(66,高-134,8,'#DFB2CD'),(776,高-142,9,'#C7DDAE'),(319,105,9,'#F0CC6D'),(535,102,7,'#E9BBC8')]:
        星(c,x,y,s,col)
    心(c,150,高-125,9,'#ECB5BF')
    心(c,689,高-115,10,'#ECB5BF')
    爪印(c,51,高-64,1.1,-25)
    爪印(c,790,高-72,1.1,25,'#D7ADB9')
    爪印(c,37,62,.9,-25,'#A7BFA4')
    爪印(c,804,56,.9,25,'#D7ADB9')
    # 轻盈的云朵标题贴纸，英文仍在四线格内。
    色(c,'#F3E8CD')
    c.roundRect(192,高-116,462,90,28,stroke=0,fill=1)
    色(c,'#FFFFFF')
    c.roundRect(189,高-111,462,90,28,stroke=0,fill=1)
    c.circle(204,高-64,27,stroke=0,fill=1)
    c.circle(638,高-60,27,stroke=0,fill=1)
    四线(c,214,高-79,413,'We love animals',40,True,True)
    # 副标题作为中央小便签。
    c.saveState()
    c.translate(281,高-130)
    c.rotate(-2)
    色(c,'#F6E8AF')
    c.roundRect(0,-62,280,62,17,stroke=0,fill=1)
    四线(c,16,-39,248,'' if 手写 else 'I like pandas.',24,居中=True)
    c.restoreState()
    # 中央熊猫插画，以透明背景融入纸面。
    c.drawImage(str(目录/'熊猫萌趣插画.png'),235,高-473,width=372,height=279,
                preserveAspectRatio=True,anchor='c',mask='auto')
    卡片(c,29,201,246,130,4,'#EAF3E6',[
        'They are black and white.','They have big bodies.'],手写)
    卡片(c,566,184,246,130,-4,'#FBE8E9',[
        'They have small ears.','They have short tails.'],手写)
    卡片(c,48,383,231,87,-4,'#FFF0C9',['They like bamboo.'],手写)
    卡片(c,571,394,225,87,4,'#ECE8F8',['They are cute.'],手写)
    # 爱心小装饰与弧形虚线，让卡片之间有自由流动的感觉。
    心(c,306,高-338,10,'#E9ACBA')
    心(c,544,高-342,8,'#E8BC9D')
    c.setStrokeColor(HexColor('#BACDB4'))
    c.setLineWidth(1.1)
    c.setDash(2,5)
    p=c.beginPath();p.moveTo(174,高-343);p.curveTo(194,高-364,235,高-349,251,高-371)
    c.drawPath(p,stroke=1,fill=0)
    p=c.beginPath();p.moveTo(667,高-341);p.curveTo(662,高-368,619,高-351,605,高-379)
    c.drawPath(p,stroke=1,fill=0)
    c.setDash()
    # 底部姓名便签。
    色(c,'#EDF3E3')
    c.roundRect(239,高-568,366,45,17,stroke=0,fill=1)
    c.setFont('中文',12)
    色(c,'#527059')
    c.drawString(256,高-551,'班级：')
    c.drawString(436,高-551,'姓名：')
    c.setStrokeColor(HexColor('#8EAB8B'))
    c.setLineWidth(.7)
    c.line(294,高-555,414,高-555)
    c.line(474,高-555,588,高-555)
    胶带(c,420,高-524,'#F3D68C',2)
    c.save()
    p=PdfReader(str(目录/文件名))
    assert len(p.pages)==1
    t=p.pages[0].extract_text()
    assert 'We love animals' in t.replace('\n','')
    if not 手写:
        for s in ['I like pandas.','They are black and white.','They have big bodies.','They have small ears.','They have short tails.','They like bamboo.','They are cute.']:
            assert s in t,s

if __name__=='__main__':
    制作('We-love-animals-可爱版.pdf')
    制作('We-love-animals-可爱手写版.pdf',True)
    print('两份可爱版 A4 横向小报已生成。')
