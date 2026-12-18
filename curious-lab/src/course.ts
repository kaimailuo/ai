import { springLessons } from './springLessons.ts'

export type Place = '教学楼' | '操场' | '菜园'
export type Subject = '科学' | '数学'
export type Control = {
  label: string
  initial: number
  max: number
  min: number
  unit: string
  choices?: string[]
}
const range = (label: string, initial: number, min: number, max: number, unit: string): Control => ({
  label,
  initial,
  min,
  max,
  unit,
})
const choose = (label: string, ...choices: string[]): Control => ({
  label,
  choices,
  initial: 0,
  min: 0,
  max: choices.length - 1,
  unit: '',
})
function quiz(question: string, answers: string[], correct: number, why: string, ...hints: string[]) {
  return { question, answers, correct, why, hint: (i: number) => hints[i > correct ? i - 1 : i] }
}
export type Reading = { result: string; detail: string; reached: boolean }
export type Lesson = {
  id: string
  title: string
  subject: Subject
  place: Place
  topic: string
  extra?: boolean
  spring?: boolean
  minutes: number
  intro: string
  controls: Control[]
  task: string
  read: (a: number, b: number) => Reading
  guess: ReturnType<typeof quiz>
  challenge: ReturnType<typeof quiz>
  field: string
  color: string
}

export const soils = ['砂质土', '壤土', '黏质土']
// 课堂示意值，固定土样体积、初始含水量、容器和观察时间。
export const drained = (soil: number, water: number) => Math.round(water * [0.75, 0.45, 0.15][soil])
// 在水平跑道上采用恒定阻力的简化模型。每格储能 0.01 J，阻力 0.1 N 或 0.2 N。
export const distance = (power: number, surface: number) => power * (surface ? 50 : 100)
export const direction = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
export const shape = ['锐角', '直角', '钝角']
export const angleType = (a: number) => shape[a < 90 ? 0 : a === 90 ? 1 : 2]
export const countFaces = (view: number, height: number) => [2 + height, 1 + height, 4][view]
export const lengthText = (n: number) => `${Math.floor(n / 10)} 厘米${n % 10 ? ` ${n % 10} 毫米` : ''}`
export const lessons: Lesson[] = [
  {
    id: 'magnet',
    title: '磁铁会推开小车吗？',
    subject: '科学',
    place: '操场',
    topic: '磁极间的作用',
    minutes: 4,
    color: '#e1f1ff',
    intro: '把磁铁固定在小车上。翻转其中一块，看看两辆车会往哪边跑。',
    controls: [choose('左车朝内的磁极', 'N 极', 'S 极'), choose('右车朝内的磁极', 'S 极', 'N 极')],
    task: '让两辆小车互相推开。',
    read: (a, b) => ({
      result: a === b ? '异极相吸' : '同极相斥',
      detail: `相对的是 ${a ? 'S' : 'N'} 极和 ${b ? 'N' : 'S'} 极。${a === b ? '两个不同的磁极把小车拉近了。' : '两个相同的磁极让小车分开了。'}`,
      reached: a !== b,
    }),
    guess: quiz(
      '两块磁铁的 N 极面对面，会怎样？',
      ['靠近', '分开', '没变化'],
      1,
      '同名磁极相互排斥，异名磁极相互吸引。',
      '换成两个一样的字母再看看箭头。',
      '磁铁隔着一小段距离也能相互作用。',
    ),
    challenge: quiz(
      '两车原来相吸，同时翻转两块磁铁呢？',
      ['仍相吸', '变成相斥', '没有磁力了'],
      0,
      'N 对 S 变成 S 对 N，还是异名磁极。',
      '试试把两块都翻转，再读一次字母。',
      '翻转会交换两端的位置，磁极还在。',
    ),
    field: '用两块条形磁铁，把四种端点组合都试一遍。哪两组会推开？',
  },
  {
    id: 'pizza',
    title: '一块披萨分几份？',
    subject: '数学',
    place: '菜园',
    topic: '分数的初步认识',
    minutes: 5,
    color: '#fff0cf',
    intro: '用菜园里的番茄做了一个披萨。把它平均分开，点一点想留给你的那几块。',
    controls: [range('平均分成', 4, 2, 8, '份'), range('留下', 1, 1, 8, '份')],
    task: '留下整个披萨的 3/8。',
    read: (a, b) => ({
      result: `留下了 ${b}/${a}`,
      detail: `分母 ${a} 表示平均分了 ${a} 份，分子 ${b} 表示留下 ${b} 份。${a === b ? '合在一起正好是一个完整的披萨。' : `还剩 ${a - b} 份。`}`,
      reached: a === 8 && b === 3,
    }),
    guess: quiz(
      '同样大的披萨，哪一块更大？',
      ['1/2', '1/4', '一样大'],
      0,
      '同一个整体，平均分的份数越少，每一份就越大。',
      '只留 1 份，把总份数从 4 改到 2。',
      '都叫一块，切法不同，大小也会不同。',
    ),
    challenge: quiz(
      '另一个披萨平均分成 6 块，拿走 2 块，还剩整个披萨的几分之几？',
      ['2/6', '4/6', '4/4'],
      1,
      '总份数还是 6，剩下 6 − 2 = 4 份。',
      '2 是拿走的份数。',
      '分母要看原来平均切成了几份。',
    ),
    field: '把一张正方形纸对折两次，涂出四分之三。',
  },
  {
    id: 'lamp',
    title: '怎样点亮小灯泡？',
    subject: '科学',
    place: '教学楼',
    topic: '开关与电路',
    minutes: 5,
    color: '#eae6ff',
    intro: '校园展台的小灯不亮了。检查开关，再试试用不同材料接起缺口。',
    controls: [choose('开关', '断开', '闭合'), choose('缺口材料', '铜片', '塑料片', '橡皮')],
    task: '让电流绕一整圈，点亮灯泡。',
    read: (a, b) => ({
      result: a && !b ? '灯泡亮了' : '灯泡没亮',
      detail: !a
        ? '开关这里有个缺口，电流走不通。'
        : b
          ? '开关合上了，但这块材料很难导电。'
          : '铜片能导电，电池、灯泡和导线连成了通路。',
      reached: !!a && !b,
    }),
    guess: quiz(
      '开关断开，缺口放着铜片，灯会亮吗？',
      ['会', '不会'],
      1,
      '整条路都要通，少一处也不行。',
      '沿着导线找一圈，开关处能通过吗？',
    ),
    challenge: quiz(
      '开关闭合时，哪样东西能代替铜片让灯亮起来？',
      ['干木条', '塑料尺', '裸铁丝'],
      2,
      '铁和铜一样，都是容易导电的金属。',
      '干木条很难导电。',
      '试试用塑料片，看灯能不能亮。',
    ),
    field: '只用干电池和配套小灯泡做实验。找一找手电筒上的开关，别碰插座。',
  },
  {
    id: 'garden',
    title: '一样长的围栏，能围多大？',
    subject: '数学',
    place: '菜园',
    topic: '周长与面积',
    extra: true,
    minutes: 6,
    color: '#e1f5d9',
    intro: '用 20 米围栏围一块长方形菜地。每格是 1 平方米，拖动右边的把手来改变形状。',
    controls: [range('横边', 7, 1, 9, '米')],
    task: '围出一块能种下 25 格菜的地。',
    read: (a) => ({
      result: `${a} × ${10 - a} = ${a * (10 - a)} 平方米`,
      detail: `横边 ${a} 米，竖边 ${10 - a} 米。两条横边和两条竖边加起来总是 20 米。${a === 5 ? '正方形围出的面积最大。' : '试试让两条邻边更接近。'}`,
      reached: a === 5,
    }),
    guess: quiz(
      '围栏长度不变，里面的格子数一定相同吗？',
      ['一定', '不一定'],
      1,
      '1 × 9 只有 9 格，5 × 5 有 25 格，两块地都用 20 米围栏。',
      '把横边调到 1 米和 5 米，各记一次。',
    ),
    challenge: quiz(
      '有 16 米围栏，哪块地用完围栏又能种更多菜？',
      ['3 米 × 5 米', '4 米 × 4 米', '2 米 × 6 米'],
      1,
      '三块地的周长都是 16 米，面积分别为 15、16 和 12 平方米。',
      '3 行 5 列是 15 格，还有更多的吗？',
      '2 行 6 列只有 12 格。',
    ),
    field: '用 20 根同样长的小棒围一围，找两种面积不同的长方形。',
  },
  {
    id: 'soil',
    title: '哪种土渗水更快？',
    subject: '科学',
    place: '菜园',
    topic: '不同质地的土壤',
    extra: true,
    minutes: 6,
    color: '#ffead8',
    intro: '用相同的杯子和等体积、一样干的土，等 1 分钟。左右两杯倒入同样多的水。',
    controls: [choose('右杯土样', ...soils), range('每杯倒水', 80, 40, 100, '毫升')],
    task: '找到比壤土渗水少的土样。',
    read: (a, b) => ({
      result: `${drained(1, b)} 毫升 对 ${drained(a, b)} 毫升`,
      detail: `左杯是壤土。${soils[a]}${['颗粒较粗，水更容易通过。', '与左杯相同，两边一样多。', '颗粒细小，水通过得较慢。'][a]}这是模拟数据，实测结果会有差别。`,
      reached: a === 2,
    }),
    guess: quiz(
      '同样时间里，哪杯下面可能接到更多水？',
      ['砂质土', '黏质土'],
      0,
      '一般情况下，砂质土颗粒之间的空隙较大，渗水较快。',
      '把右杯分别换成两种土，看接水杯的高度。',
    ),
    challenge: quiz(
      '想公平地比较土样，应该只改变什么？',
      ['倒水量', '土的种类', '观察时间'],
      1,
      '只改变土的种类，才容易找到渗水量不同的原因。',
      '倒得多，也可能接得多。',
      '多等一会儿也会影响结果。',
    ),
    field: '观察雨后的沙坑和花坛，记下积水的变化。还可能有哪些原因？',
  },
  {
    id: 'blocks',
    title: '积木藏到哪里了？',
    subject: '数学',
    place: '教学楼',
    topic: '观察物体',
    minutes: 5,
    color: '#dff4ff',
    intro: '用小方块搭一座楼。左图是模型，右图是站在一个方向看到的样子。',
    controls: [choose('从哪里看', '正面', '右面', '上面'), range('最高一摞', 2, 1, 4, '层')],
    task: '搭到 4 层，再从上面找出 4 个方格。',
    read: (a, b) => ({
      result: `看到 ${countFaces(a, b)} 个方格`,
      detail: `实际有 ${b + 3} 块积木。${['后排的积木被前排挡住了。', '同一排里的积木会互相遮住。', '从上面只能看到每摞的最上面一块。'][a]}`,
      reached: b === 4 && a === 2,
    }),
    guess: quiz(
      '只给最高的一摞加一块，从上面看会变吗？',
      ['会', '不会'],
      1,
      '底下占的位置没变，俯视图就没变。',
      '把视角切到上面，只改变层数。',
    ),
    challenge: quiz(
      '从正面看到 3 个方格，实际一定只有 3 块吗？',
      ['一定', '不一定'],
      1,
      '视线被挡住时，后面还可能藏着积木。',
      '把最高的一摞调到 1 层，再看看后排。',
    ),
    field: '用纸盒搭个模型，请同桌只看你画的正面图，试试能搭出几种。',
  },
  {
    id: 'car',
    title: '小车能跑多远？',
    subject: '科学',
    place: '操场',
    topic: '动力小车',
    extra: true,
    minutes: 6,
    color: '#ffebde',
    intro: '给发条小车上劲，按「发车」试跑。比较路面时，让发条格数保持不变。',
    controls: [range('发条储能', 3, 1, 9, '格'), choose('跑道', '光滑', '粗糙')],
    task: '在粗糙跑道上跑到 400 毫米。',
    read: (a, b) => ({
      result: `${distance(a, b)} 毫米`,
      detail: `${b ? '粗糙跑道阻力大，同样的发条格数只能跑一半。' : '光滑跑道阻力小，每多一格就多跑 100 毫米。'}这是阻力固定的模型，真实小车要多试几次。`,
      reached: b === 1 && a === 8,
    }),
    guess: quiz(
      '上同样多的劲，在哪条跑道上跑得更远？',
      ['粗糙', '光滑'],
      1,
      '同样的储能，克服较小的阻力能走更远。',
      '保持格数不变，换跑道比较终点。',
    ),
    challenge: quiz(
      '只想知道发条格数有什么影响，哪组比较合适？',
      ['同一路面，3 格和 6 格', '不同路面，3 格和 6 格', '不同路面，都 3 格'],
      0,
      '同一辆车、同一路面，只改变储能格数。',
      '同时换了路面和格数，难以判断原因。',
      '这样比较的是路面。',
    ),
    field: '用同一辆玩具车在两种地面各试三次。起点和上劲程度保持一样。',
  },
  {
    id: 'measure',
    title: '小车停在哪一格？',
    subject: '数学',
    place: '操场',
    topic: '毫米和分米',
    minutes: 4,
    color: '#fff3c8',
    intro: '从起点的 0 刻度开始，拖动小车的定位线。放大镜里每个小格是 1 毫米。',
    controls: [range('到起点的距离', 135, 0, 900, '毫米')],
    task: '把定位线移到 2 分米 5 毫米处。',
    read: (a) => ({
      result: `${a} 毫米 = ${lengthText(a)}`,
      detail: `10 毫米是 1 厘米，100 毫米是 1 分米。这里有 ${Math.floor(a / 100)} 个整分米，余下 ${a % 100} 毫米。`,
      reached: a === 205,
    }),
    guess: quiz(
      '1 厘米里有几小格毫米？',
      ['10 格', '100 格'],
      0,
      '1 厘米 = 10 毫米。',
      '100 毫米是 1 分米，数数放大镜里的小格。',
    ),
    challenge: quiz(
      '3 分米 6 毫米一共多少毫米？',
      ['36', '306', '360'],
      1,
      '3 分米是 300 毫米，再加 6 毫米。',
      '1 分米里有 100 毫米。',
      '余下的是 6 毫米，直接加 6。',
    ),
    field: '找一把尺子，量量橡皮的长度，分别用两种单位记下来。',
  },
  {
    id: 'compass',
    title: '转个身，北在哪儿？',
    subject: '科学',
    place: '操场',
    topic: '指南针',
    minutes: 4,
    color: '#dff4ef',
    intro: '把指南针平放。转动表盘，让小三角指向不同方向，观察红色的 N 端。',
    controls: [range('顺时针旋转', 1, 0, 7, '格')],
    task: '把表盘的「北」字对准红色指针。',
    read: (a) => ({
      result: `表盘转向${direction[a]}方`,
      detail: `每格转 45°。表盘转了 ${a * 45}°，磁针静止后 N 端仍指向北方附近。模型忽略磁偏角。`,
      reached: a === 0,
    }),
    guess: quiz(
      '转动指南针的外壳，磁针稳定后还指向原来的方向吗？',
      ['是', '否'],
      0,
      '自由转动的磁针会在地球磁场作用下指示南北。',
      '看红色针尖和画面上方的北方标记。',
    ),
    challenge: quiz(
      '想在操场辨方向，指南针放在哪里更合适？',
      ['磁铁旁', '远离铁架的平地', '贴着铁门'],
      1,
      '磁铁和附近的铁制品可能干扰磁针。',
      '附近的磁铁也会影响磁针。',
      '铁门也可能影响指向。',
    ),
    field: '在空旷处用指南针找北，画出校门大约在你哪个方向。',
  },
  {
    id: 'angle',
    title: '门开多大是直角？',
    subject: '数学',
    place: '教学楼',
    topic: '线和角',
    minutes: 4,
    color: '#ffebd5',
    intro: '从上往下看门。把门推开一些，比较门扇和关门时的位置形成的角。',
    controls: [range('张开的角', 55, 10, 170, '°'), range('门扇长度', 90, 60, 110, '厘米')],
    task: '把门打开到一个直角。',
    read: (a) => ({
      result: `${a}° · ${angleType(a)}`,
      detail: `这个角${a === 90 ? '正好是' : a < 90 ? '小于' : '大于'}一个直角。门扇长短变了，只要张开的程度一样，角就一样大。`,
      reached: a === 90,
    }),
    guess: quiz(
      '门扇加长，张开的程度不变，角会变大吗？',
      ['会', '不会'],
      1,
      '角的大小只和两条边张开的程度有关。',
      '只调整门扇长度，看角上的弧线变不变。',
    ),
    challenge: quiz(
      '从直角再多打开一点，还没到一条直线，是什么角？',
      ['锐角', '直角', '钝角'],
      2,
      '比直角大、比平角小的是钝角。',
      '锐角比直角小。',
      '已经超过了 90°。',
    ),
    field: '用纸的一角比一比，找一个比直角小的角。',
  },
  {
    id: 'air',
    title: '空气也能挤一挤？',
    subject: '科学',
    place: '教学楼',
    topic: '气体、液体和固体',
    minutes: 5,
    color: '#dff2ff',
    intro: '堵住无针注射器的出口，慢慢推活塞。换成水，再试同样的推力。',
    controls: [choose('装入', '空气', '水'), range('推力', 1, 0, 4, '档')],
    task: '把 20 毫升空气压到原来的一半。',
    read: (a, b) => ({
      result: `约 ${a ? 20 : Math.round(20 / (1 + b / 4))} 毫升`,
      detail: a
        ? '水很难被压缩，这点变化在刻度上看不出来。'
        : '空气占据空间，受压时体积变小。蓝点数量没变，彼此更近了。这里假设温度不变。',
      reached: a === 0 && b === 4,
    }),
    guess: quiz(
      '同样用力，哪种物质更容易被压缩？',
      ['水', '空气'],
      1,
      '相同条件下，气体比液体容易压缩。',
      '把推力调到最大，切换两种物质。',
    ),
    challenge: quiz(
      '密封好，空气被压缩后，里面空气的量怎样了？',
      ['变少', '变多', '不变'],
      2,
      '没有空气进出，占的空间变小，空气的量不变。',
      '观察蓝点有没有跑出去。',
      '活塞往里推，没有加入空气。',
    ),
    field: '轻轻捏一捏密封的空气袋，松开手，看看它会怎样。',
  },
  {
    id: 'seeds',
    title: '一共要多少粒种子？',
    subject: '数学',
    place: '菜园',
    topic: '多位数乘一位数',
    minutes: 5,
    color: '#e2f5da',
    intro: '每盘播一样多的种子。十粒摆满一行，先数整行，再数零散的种子。',
    controls: [range('每盘种子', 13, 10, 29, '粒'), range('育苗盘', 3, 1, 6, '盘')],
    task: '用 4 个育苗盘，一共播 96 粒。',
    read: (a, b) => ({
      result: `${a} × ${b} = ${a * b} 粒`,
      detail: `整十的部分有 ${a - (a % 10)} × ${b} = ${(a - (a % 10)) * b} 粒，零散的有 ${a % 10} × ${b} = ${(a % 10) * b} 粒。把两部分加起来。`,
      reached: a === 24 && b === 4,
    }),
    guess: quiz(
      '13 粒一盘，摆 3 盘，会超过 30 粒吗？',
      ['会', '不会'],
      0,
      '每盘先放 10 粒就有 30 粒，另外每盘还有 3 粒。',
      '每盘 13 粒，比 10 粒多。',
    ),
    challenge: quiz(
      '每盘 26 粒，3 盘一共几粒？',
      ['63', '78', '68'],
      1,
      '20 × 3 = 60，6 × 3 = 18，合起来 78 粒。',
      '每一盘都有 6 粒零散的种子。',
      '6 × 3 是 18，记得加上这个十。',
    ),
    field: '把班里的书按每摞 12 本放好。4 摞有多少本？',
  },
  ...springLessons({ range, choose, quiz }).map((l) => ({ ...l, spring: true })),
]

export type LessonHelpers = { range: typeof range; choose: typeof choose; quiz: typeof quiz }

export function setValue(lesson: Lesson, values: number[], i: number, value: number) {
  const next = [...values]
  const { min, max } = lesson.controls[i]
  next[i] = Math.min(max, Math.max(min, Math.round(value)))
  if (lesson.id === 'pizza') next[1] = Math.min(next[0], next[1])
  return next
}
