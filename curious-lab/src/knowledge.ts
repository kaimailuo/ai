import { lessons } from './course.ts'
import { springChapters, springMath, springScience } from './springKnowledge.ts'

export const groups = [
  '数学 · 三年级上册',
  '科学 · 三年级上册',
  '校园拓展',
  springMath,
  springScience,
] as const
export type Point = [name: string, explanation: string, example: string, lab?: string]
export type Chapter = {
  id: string
  group: (typeof groups)[number]
  number: string
  name: string
  points: Point[]
}
const math = groups[0],
  science = groups[1],
  extra = groups[2]
export const chapters: Chapter[] = [
  {
    id: 'views',
    group: math,
    number: '01',
    name: '观察物体',
    points: [
      [
        '从不同方向看',
        '站的位置不同，看到的形状可能不同。正面看宽和高，上面看占了多大地方。',
        '把圆柱形水杯竖着放。只看外轮廓，从上面看是圆，从正面看像长方形。',
        'blocks',
      ],
      [
        '遮挡与还原',
        '一块积木可能挡住另一块。只看一个方向，往往猜不出总块数。',
        '两个方块一前一后摆，从正面看到一个正方形。从上面看，就能找到后面那块。',
        'blocks',
      ],
      [
        '拆盒子',
        '把纸盒沿一些棱剪开，摊平后可以观察每个面的形状和位置。',
        '给正方体盒子的顶面和底面涂上不同颜色。摊开后找一找，这两个面不会共用一条边。',
      ],
    ],
  },
  {
    id: 'operations',
    group: math,
    number: '02',
    name: '混合运算',
    points: [
      [
        '同级运算',
        '只有加减，或只有乘除时，按从左到右的顺序计算。',
        '24 ÷ 4 × 2 先算 24 ÷ 4 = 6，再算 6 × 2 = 12。',
      ],
      [
        '先乘除后加减',
        '没有括号时，先算乘除，再算加减。想一想每一步求的是什么。',
        '每排 6 盆花，摆 3 排，再加 2 盆。2 + 6 × 3 = 2 + 18 = 20。',
      ],
      [
        '小括号',
        '算式里有小括号，先算括号里的部分。',
        '每组有 2 盆红花和 6 盆黄花，3 组共有 (2 + 6) × 3 = 24 盆。',
      ],
    ],
  },
  {
    id: 'length',
    group: math,
    number: '03',
    name: '毫米、分米和千米',
    points: [
      [
        '毫米与厘米',
        '1 厘米 = 10 毫米。量长度时要看两端相隔多少个小格。',
        '橡皮左端对着 2 厘米，右端对着 5 厘米。橡皮长 3 厘米，也就是 30 毫米。',
        'measure',
      ],
      [
        '分米与米',
        '1 分米 = 10 厘米，1 米 = 10 分米。',
        '小车走了 400 毫米，等于 40 厘米，也就是 4 分米。',
        'measure',
      ],
      [
        '千米与米',
        '千米也叫公里，常用来表示比较长的路程。1 千米 = 1000 米。',
        '一圈 200 米的操场，沿同一条跑道走 5 圈就是 1 千米。',
      ],
    ],
  },
  {
    id: 'weight',
    group: math,
    number: '实践',
    name: '曹冲称象的故事',
    points: [
      [
        '克、千克和吨',
        '1 千克 = 1000 克，1 吨 = 1000 千克。根据物品的轻重选择合适的单位。',
        '一袋面粉 2 千克，500 袋这样的面粉共重 1000 千克，正好 1 吨。',
      ],
      [
        '等量代换',
        '不方便直接称的物体，可以换成总质量相同、方便称的东西。',
        '同一条船在同一水域，其他载重不变。把大象换成石块，让船回到原来水线，再分批称出石块总质量。',
      ],
      [
        '看秤称重',
        '先看秤是否归零。称食物时，别把容器的质量也算进去。',
        '碗和豆子共 650 克，空碗 200 克。豆子重 650 − 200 = 450 克。',
      ],
    ],
  },
  {
    id: 'multiply',
    group: math,
    number: '04',
    name: '多位数乘一位数',
    points: [
      [
        '口算乘法',
        '把整十数看成几个十，先算有多少个十。',
        '30 × 4 是 3 个十乘 4，得到 12 个十，也就是 120。',
        'seeds',
      ],
      [
        '笔算与进位',
        '从个位乘起，哪一位满十，就向前一位进一。',
        '26 × 3，个位 6 × 3 = 18，写 8 进 1。十位是 2 × 3 + 1 = 7，积是 78。',
        'seeds',
      ],
      [
        '中间有 0 的乘法',
        '0 乘任何数都得 0。算到这一位时，前面进过来的数还要加上。',
        '105 × 3，个位 5 × 3 进 1，十位 0 × 3 + 1 = 1，最后是 315。',
      ],
      [
        '估算',
        '先用接近的整十或整百数估一估，检查结果是否合理。',
        '每箱 98 个，3 箱比 100 × 3 = 300 个少一点。算成 394 就不合理。',
      ],
    ],
  },
  {
    id: 'code',
    group: math,
    number: '实践',
    name: '数字编码',
    points: [
      [
        '读懂编码',
        '数字可以表示数量，也可以当作编号。先找出每一段表示什么。',
        '图书编号 02-015 中，前两位代表书架，后三位代表顺序。它指向第 2 架的第 15 本书。',
      ],
      [
        '编制学号',
        '先约定各段的长度和含义，给每个人分配不同的编号。',
        '用一位年级、两位班级、两位序号。三年级二班的 7 号编为 30207，前面的 0 要保留。',
      ],
    ],
  },
  {
    id: 'lines',
    group: math,
    number: '05',
    name: '线和角',
    points: [
      [
        '线段、射线和直线',
        '线段有两个端点，射线有一个端点，直线没有端点。线段的长度可以测量。',
        '尺子的一条直边可以看作线段。从一个端点向一边无限延伸，就得到一条射线。',
      ],
      [
        '角的顶点和边',
        '从同一个点引出的两条射线组成一个角。共同的端点是顶点，两条射线是角的边。',
        '门轴的位置像顶点。把门扇加长，张开的程度不变，角就不变。',
        'angle',
      ],
      [
        '锐角、直角和钝角',
        '直角是 90°。锐角比直角小，钝角比直角大又比平角小。',
        '用三角尺的直角去比。钟面上 3 时整，两针形成的较小角是直角。',
        'angle',
      ],
    ],
  },
  {
    id: 'fractions',
    group: math,
    number: '06',
    name: '分数的初步认识',
    points: [
      [
        '平均分与几分之一',
        '把一个整体平均分成几份，每份就是它的几分之一。每份必须同样大。',
        '饼切成大小不同的 4 块，不能把每一块都说成这张饼的 1/4。',
        'pizza',
      ],
      [
        '分子和分母',
        '分数线下面的分母表示平均分成的份数，上面的分子表示取了几份。',
        '把一张饼平均切成 8 份，取 3 份就是 3/8，读作八分之三。',
        'pizza',
      ],
      [
        '比较分数',
        '同一整体只取一份，平均分得越多，每一份越小。分母相同，取的份数越多，分数越大。',
        '同样大的两张饼，1/2 比 1/4 大。都分成 4 份时，3/4 比 1/4 大。',
        'pizza',
      ],
      [
        '同分母分数加减',
        '每一份的大小相同，直接把份数相加或相减，分母不变。',
        '3 个八分之一加 2 个八分之一，是 5 个八分之一。3/8 + 2/8 = 5/8。',
        'pizza',
      ],
      [
        '一组物品的几分之几',
        '可以把一些物品合起来看作一个整体。先平均分，再取需要的份数。',
        '12 颗番茄的 2/3 是多少？平均分成 3 份，每份 4 颗，取 2 份就是 8 颗。',
      ],
    ],
  },
  {
    id: 'review',
    group: math,
    number: '07',
    name: '复习与关联',
    points: [
      [
        '数量关系',
        '先找出每份数、份数和总数之间的关系，再选择运算方法。',
        '4 个盘子，每盘 15 粒，另有 8 粒。先求盘里的，再求总数，15 × 4 + 8 = 68。',
        'seeds',
      ],
      [
        '估一估再测量',
        '先选合适的单位估一估，再实际测量并比较差别。',
        '估计铅笔长 2 分米，实测 18 厘米。换成同一单位，发现估长了 2 厘米。',
        'measure',
      ],
    ],
  },
  {
    id: 'magnets',
    group: science,
    number: '01',
    name: '有趣的磁铁',
    points: [
      [
        '磁铁的磁极',
        '磁铁上磁性最强的部位叫磁极。常见条形磁铁的两端分别是 N 极和 S 极。',
        '用同一块条形磁铁的不同位置接近相同的回形针，比较两端和中间能吸起多少。',
        'magnet',
      ],
      [
        '磁极间的作用',
        '同名磁极相互排斥，异名磁极相互吸引。相互作用可以隔着一小段距离发生。',
        '让 N 极对着 N 极，小车会分开。翻转其中一块磁铁，小车会靠近。',
        'magnet',
      ],
      [
        '指南针',
        '能自由转动的小磁针静止后，大致指向南北方向。N 端指向北方附近。',
        '平放指南针，远离磁铁和铁架。等磁针稳定后，转动表盘，让北字对准 N 端。',
        'compass',
      ],
    ],
  },
  {
    id: 'matter',
    group: science,
    number: '02',
    name: '气体、液体和固体',
    points: [
      [
        '空气占据空间',
        '看不见的空气也占据空间，受压时体积可以明显缩小。',
        '把纸巾塞在杯底，杯口竖直向下压入水中。杯里的空气占着空间，水很难碰到纸巾。',
        'air',
      ],
      [
        '空气有质量吗',
        '空气有质量。测量前后要尽量保持容器外形和其他条件相同。',
        '给同一个外形几乎不变的球补气。用足够灵敏的秤比较补气前后的质量。',
      ],
      [
        '认识液体',
        '液体会流动，没有固定的形状。在相同条件下，换个容器，体积基本不变。',
        '把水从矮胖杯倒入细高杯，水面升高了。没有洒出或加水时，水量没增加。',
      ],
      [
        '比较三种状态',
        '固体通常有固定形状。液体有一定体积，气体能充满所在的容器。',
        '石块换个盒子形状不变。水随杯子改变形状。空气还比水容易压缩。',
        'air',
      ],
    ],
  },
  {
    id: 'electric',
    group: science,
    number: '03',
    name: '家庭用电',
    points: [
      [
        '手电筒的秘密',
        '电池提供电能。电池两极分别接到灯泡的两个接点，形成通路，合适的小灯泡才能发光。',
        '从干电池一极出发，沿导线经过灯泡，最后回到另一极。试着在图上走一遍。',
        'lamp',
      ],
      [
        '开关与电路',
        '开关控制电路的通断。开关断开时，简单串联电路里没有持续电流。',
        '开关闭合后灯还没亮，检查其他地方是不是也断开了。',
        'lamp',
      ],
      [
        '导体与绝缘体',
        '容易导电的材料叫导体，很难导电的材料叫绝缘体。可以用低压检测电路做比较。',
        '用完好的干电池和小灯泡做检测器。缺口接铜片时灯亮，换成干燥的塑料片时灯灭。',
        'lamp',
      ],
      [
        '安全用电',
        '家用插座有危险。课堂检测器只用于不带电的小物品，不接插座或电器。',
        '如果看到电线破损，先远离，告诉老师或家长。不要用手摸，也不要自己修。',
      ],
    ],
  },
  {
    id: 'body',
    group: science,
    number: '04',
    name: '消化与呼吸',
    points: [
      [
        '食物的营养',
        '不同食物提供的营养成分和含量不同，搭配多种食物有助于营养均衡。',
        '米饭富含淀粉，鸡蛋能提供蛋白质，蔬菜能提供维生素和膳食纤维。',
      ],
      [
        '消化器官',
        '食物从口腔进入，经过食道、胃、小肠和大肠。许多营养物质在小肠被吸收。',
        '牙齿把食物嚼碎，唾液帮助消化。胃会搅拌食物，消化还会在小肠继续。',
      ],
      [
        '呼吸器官',
        '吸气时空气通过鼻腔等部位和气管、支气管进入肺。肺是气体交换的重要场所。',
        '吸气时胸廓通常扩大，呼气时缩小。把手轻放在胸前，感受一次平静呼吸。',
      ],
      [
        '呼吸次数',
        '一吸一呼算一次呼吸。比较时要用相同的计时长度。',
        '分别记录安静时和正常步行后一分钟的呼吸次数。运动后呼吸往往会加快。',
      ],
      [
        '保护消化和呼吸器官',
        '吃饭时细嚼慢咽，饭前洗手。保持空气流通，远离烟尘。',
        '午餐时先咽下食物再说话，减少食物误入气管的风险。',
      ],
    ],
  },
  {
    id: 'buildings',
    group: science,
    number: '05',
    name: '小小建筑师',
    points: [
      [
        '建筑中的材料',
        '要根据用途选择材料。透光性、防水性、强度和轻重都可能影响选择。',
        '窗户需要采光，可以用透明玻璃。屋顶要挡雨，应选择能防水的材料。',
      ],
      [
        '建筑中的结构',
        '三角形具有稳定性。给容易变形的四边形框架加一根斜撑，可以提高稳定性。',
        '用纸条和可转动的连接点做四边形，轻推一个角。加上对角斜撑后再推一次。',
      ],
      [
        '设计与改进模型',
        '先提出要求，再画草图、选择材料、制作、测试，根据测试结果改进。',
        '用一张纸搭跨过两摞书的桥。保持跨度不变，比较平纸和折成波浪的纸能承受多少枚硬币。',
      ],
    ],
  },
  {
    id: 'plots',
    group: extra,
    number: '数学',
    name: '周长与面积',
    points: [
      [
        '周长',
        '封闭图形一周的长度是周长。长方形有两组分别相等的对边。',
        '长 7 米、宽 3 米，围一圈要用 (7 + 3) × 2 = 20 米围栏。',
        'garden',
      ],
      [
        '面积',
        '面积表示面的大小。长方形的面积可以用每行的方格数乘行数来算。',
        '7 × 3 有 21 格，5 × 5 有 25 格。两块地的周长都是 20 米，面积却不同。',
        'garden',
      ],
    ],
  },
  {
    id: 'ground',
    group: extra,
    number: '科学',
    name: '不同质地的土壤',
    points: [
      [
        '土壤的渗水性',
        '砂质土颗粒较粗，水通常更容易通过。黏质土颗粒细小，水通过得较慢。',
        '比较相同时间内各杯下面收集的水量。收集的水越多，说明这次渗下来的水越多。',
        'soil',
      ],
      [
        '控制变量',
        '比较一种因素的影响时，尽量让其他条件相同。',
        '只换土样，保持土的体积、干湿程度、杯子、倒水量和观察时间相同。',
        'soil',
      ],
    ],
  },
  {
    id: 'motion',
    group: extra,
    number: '科学',
    name: '动力小车',
    points: [
      [
        '储能和运动',
        '拧紧发条可以储存能量。松开发条，车轮转起来，小车向前跑。',
        '在同一条跑道上，分别用 3 格和 6 格储能发车。比较两次停车位置。',
        'car',
      ],
      [
        '阻力与路程',
        '在储能相同的模型中，阻力越大，小车停下来之前走的路程越短。',
        '固定发条格数，只改变路面。记下两次距离，再到测量台把毫米换成厘米。',
        'car',
      ],
    ],
  },
  ...springChapters,
]

export const points = chapters.flatMap((chapter) =>
  chapter.points.map(([name, explanation, example, lab], index) => ({
    key: `${chapter.id}/${index + 1}`,
    chapter,
    name,
    explanation,
    example,
    lab,
  })),
)
export function chapterLabs(chapter: Chapter) {
  return lessons.filter((l) => chapter.points.some((p) => p[3] === l.id))
}
export const chapterOf = (id: string) => chapters.find((ch) => ch.points.some((p) => p[3] === id))
export const inChapter = (ch: Chapter) => points.filter((p) => p.chapter === ch)
export type Topic = (typeof points)[number]
export const pointURL = (point: Topic) => `#/learn/${point.key}`
export const unitURL = (chapter: Chapter) => `#/learn/${chapter.id}`
export const labURL = (point: Topic) => `#/${point.lab}/${point.key}`

export const terms = { all: '全年', autumn: '上册', spring: '下册' }
export type Term = keyof typeof terms
export const termOf = (chapter: Chapter) =>
  chapter.group === springMath || chapter.group === springScience ? 'spring' : 'autumn'
export const termURL = (term: Term, page = '') =>
  `#/${[page, term === 'all' ? '' : term].filter(Boolean).join('/')}`
function scope(term: Term) {
  const units = chapters.filter((c) => term === 'all' || termOf(c) === term)
  const topics = points.filter((p) => units.includes(p.chapter))
  const ids = new Set(topics.map((p) => p.lab))
  const labs = lessons.filter((l) => ids.has(l.id))
  if (term === 'spring') labs.sort((a, b) => Number(!!a.extra) - Number(!!b.extra))
  return {
    term,
    units,
    topics,
    labs,
    groups: groups.filter((g) => units.some((c) => c.group === g)),
    experiment: (id: string) => {
      const source =
        term === 'spring' && chapterOf(id)?.group === extra ? topics.find((p) => p.lab === id) : undefined
      return source ? labURL(source) : `#/${id}`
    },
  }
}
const books = { all: scope('all'), autumn: scope('autumn'), spring: scope('spring') }
export type Curriculum = ReturnType<typeof scope>

// 同一实验可能用于新课和复习。链接保留来时的知识点，直接打开实验则定位到主单元。
export function locate(path: string) {
  const [first, id, index] = path.split('/')
  const page = first === 'spring' || first === 'autumn' ? '' : first
  const lesson = lessons.find((l) => l.id === page)
  const point = points.find(
    (p) => p.key === `${id}/${index}` && (page === 'learn' || (lesson && p.lab === page)),
  )
  const chapter =
    point?.chapter ??
    (lesson ? chapterOf(page) : page === 'learn' ? chapters.find((c) => c.id === id) : undefined)
  const selected = page ? id : first
  const term = chapter ? termOf(chapter) : selected === 'spring' || selected === 'autumn' ? selected : 'all'
  return { page, lesson, chapter, point, curriculum: books[term] }
}
export type Location = ReturnType<typeof locate>
export type Learning = { read: Set<string>; completed: Set<string> }
export function progress(chapter: Chapter, read: Set<string>) {
  return `${inChapter(chapter).filter((p) => read.has(p.key)).length}/${chapter.points.length}`
}
