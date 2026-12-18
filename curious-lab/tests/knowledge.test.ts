import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessons } from '../src/course.ts'
import {
  chapters,
  points,
  groups,
  inChapter,
  chapterLabs,
  locate,
  labURL,
  pointURL,
  unitURL,
  progress,
  termURL,
} from '../src/knowledge.ts'

test('目录中的单元和知识点都有独立链接、讲解与例子', () => {
  assert.equal(new Set(chapters.map((c) => c.id)).size, chapters.length)
  assert.equal(new Set(points.map((p) => p.key)).size, points.length)
  for (const chapter of chapters) {
    assert.equal(locate(unitURL(chapter).slice(2)).chapter, chapter)
    assert.ok(chapter.points.length)
    for (const p of inChapter(chapter)) {
      assert.equal(locate(pointURL(p).slice(2)).point, p)
      assert.ok(p.explanation.trim() && p.example.trim())
      if (p.lab) {
        const current = locate(labURL(p).slice(2))
        assert.equal(current.lesson?.id, p.lab)
        assert.equal(current.point, p)
        assert.equal(current.chapter, chapter)
        assert.ok(chapterLabs(chapter).includes(current.lesson!))
      }
    }
  }
})

test('全部实验都有主单元，复习链接保留来源，跨学科跳转仍能定位', () => {
  for (const lesson of lessons) {
    const { chapter } = locate(lesson.id)
    assert.ok(chapter)
    const offset = lesson.spring ? 3 : 0
    assert.equal(
      chapter.group,
      lesson.extra ? groups[2] : groups[offset + (lesson.subject === '数学' ? 0 : 1)],
    )
  }
  assert.equal(locate('measure/from-car').chapter?.id, 'length')
  assert.equal(locate('measure/review/2').chapter?.id, 'review')
  assert.equal(locate('measure/review/1').chapter?.id, 'length')
  assert.equal(locate('learn/unknown/1').chapter, undefined)
})

test('分册目录、共用实验和全年统计互相对应，原来的链接仍可用', () => {
  const spring = locate('catalog/spring').curriculum
  const autumn = locate('autumn').curriculum
  assert.deepEqual([spring.units.length, spring.topics.length, spring.labs.length], [14, 54, 13])
  assert.deepEqual([autumn.units.length, autumn.topics.length, autumn.labs.length], [17, 53, 12])
  assert.equal(spring.topics.filter((p) => p.chapter.group === '科学 · 三年级下册').length, 19)
  assert.ok(spring.units.every((c) => chapterLabs(c).length > 0))
  assert.deepEqual(
    autumn.labs.filter((l) => spring.labs.includes(l)).map((l) => l.id),
    ['garden', 'soil', 'car'],
  )
  assert.equal(locate('').curriculum.labs.length, new Set([...autumn.labs, ...spring.labs]).size)
  for (const term of [autumn, spring]) {
    for (const page of ['', 'catalog', 'progress', 'notes'])
      assert.equal(locate(termURL(term.term, page).slice(2)).curriculum, term)
    for (const l of term.labs) {
      const dest = locate(term.experiment(l.id).slice(2))
      assert.equal(dest.lesson, l)
      assert.equal(dest.curriculum, term)
    }
  }
  assert.equal(locate('learn/fractions/2').point?.name, '分子和分母')
  assert.equal(locate('car').chapter?.id, 'motion')
  assert.equal(locate('car/vehicles/3').point?.name, '赛小车')
})

test('知识点进度按单元分别计数，重复标记同一项只计一次', () => {
  const read = new Set(['fractions/2', 'fractions/2', 'review/1'])
  assert.equal(progress(locate('pizza').chapter!, read), '1/5')
  assert.equal(progress(locate('measure').chapter!, read), '0/3')
  read.delete('fractions/2')
  assert.equal(progress(locate('pizza').chapter!, read), '0/5')
})
