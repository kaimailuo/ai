import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessons, setValue, drained, distance, countFaces } from '../src/course.ts'
import { monthDays, leftSalt, money, blockTravel } from '../src/springLessons.ts'

test('月历的平年、闰年与整百年规则正确', () => {
  for (const y of [1900, 2000, 2027, 2028, 2100]) {
    const leap = y === 2000 || y === 2028
    assert.equal(monthDays(y, 2), leap ? 29 : 28)
    assert.equal(
      Array.from({ length: 12 }, (_, i) => monthDays(y, i + 1)).reduce((s, n) => s + n),
      leap ? 366 : 365,
    )
  }
})

test('下册数学实验的结果符合余数、面积、总票数和钱数关系', () => {
  const lab = (id: string) => lessons.find((l) => l.id === id)!.read
  assert.equal(lab('share')(23, 5).result, '23 ÷ 5 = 4 …… 3')
  assert.equal(lab('share')(40, 2).result, '40 ÷ 2 = 20')
  assert.ok(lab('tiles')(4, 6).reached && lab('tiles')(6, 4).reached)
  assert.equal(lab('tiles')(3, 8).reached, false)
  assert.equal(lab('votes')(0, 20).result, '跳绳 20 票，踢毽子 20 票')
  assert.equal(money(28 + 15), '4.3')
  assert.match(lab('market')(28, 15).detail, /0\.7 元/)
})

test('水减少时杯底盐量不减少，木块移动距离与高度和板面一致', () => {
  for (let salt = 10; salt <= 50; salt++) {
    let last = 0
    for (const water of [100, 75, 50, 25]) {
      const left = leftSalt(salt, water)
      assert.ok(left >= last && left <= salt)
      assert.equal(salt - left, Math.min(salt, (water * 36) / 100))
      last = left
    }
  }
  for (let h = 1; h <= 8; h++) {
    assert.ok(blockTravel(h, 0) > blockTravel(h, 1))
    assert.ok(blockTravel(h, 1) > blockTravel(h - 1, 1))
  }
})

test('所有实验目标都能从初始值通过控件达成，每个错误选项都有提示', () => {
  for (const lesson of lessons) {
    const [a, b] = lesson.controls
    let reachable = false
    for (let i = a.min; i <= a.max; i++) {
      for (let j = b?.min ?? 0; j <= (b?.max ?? 0); j++) {
        if (lesson.id === 'pizza' && j > i) continue
        const reading = lesson.read(i, j)
        assert.doesNotMatch(reading.result + reading.detail, /undefined|NaN|Infinity/)
        reachable ||= reading.reached
      }
    }
    assert.ok(reachable, lesson.id)
    assert.equal(lesson.read(a.initial, b?.initial).reached, false, lesson.id)
    for (const q of [lesson.guess, lesson.challenge]) {
      assert.ok(q.answers[q.correct])
      q.answers.forEach((_, i) => {
        if (i !== q.correct) assert.ok(q.hint(i))
      })
    }
  }
})

test('改切披萨时留下的份数不超过整张', () => {
  const lesson = lessons.find((l) => l.id === 'pizza')!
  assert.deepEqual(setValue(lesson, [8, 7], 0, 2), [2, 2])
  assert.deepEqual(setValue(lesson, [3, 1], 1, 8), [3, 3])
})

test('每次试跑都能用测量台读取，阻力增加后滑行距离缩短', () => {
  const ruler = lessons.find((l) => l.id === 'measure')!.controls[0]
  for (let power = 1; power <= 9; power++) {
    assert.ok(distance(power, 1) < distance(power, 0))
    assert.ok(distance(power, 0) <= ruler.max)
  }
})

test('控水对照中没有多出来的水，三杯的渗水量排序不随倒水量反转', () => {
  for (let water = 40; water <= 100; water++) {
    const [sand, loam, clay] = [0, 1, 2].map((s) => drained(s, water))
    assert.ok(water >= sand && sand > loam && loam > clay && clay >= 0)
  }
})

test('同一底面叠高，俯视图不变，正面多一格', () => {
  for (let height = 1; height < 4; height++) {
    assert.equal(countFaces(2, height), countFaces(2, height + 1))
    assert.equal(countFaces(0, height) + 1, countFaces(0, height + 1))
  }
})
