import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { buildLecturePrompt } from '../src/ai/prompt'
import { DEFAULT_HABITS } from '../src/teaching/habits'
import { buildContinuousPrompt } from '../src/study/continuous'
import { buildDigestPrompt } from '../src/study/digest'
import { buildPagePlanPrompt } from '../src/study/pagewise'
import {
  buildCheckFeedbackPrompt,
  buildStudyChatPrompt,
  buildStudyPlanPrompt,
  buildStudyQuizGradePrompt,
  buildStudyQuizPrompt,
  buildStudySummaryPrompt,
  buildStudySummaryToolPrompt,
  buildStudyTeachbackPrompt,
  buildTeacherNotePrompt,
} from '../src/study/prompt'
import type { StudySkill, StudyUnit } from '../src/shared/study'

/**
 * 用户要的是老师当面讲话，不是填空表格。这里锁住两类回退：
 * 1. 提示词里重新出现“例子 → 规则 → 反例 → 总结”这类固定骨架；
 * 2. 回答末尾重新出现“例子：/规则：/补充：/停一下：”这类栏目名。
 * 否定句（不要写“例子：”）本身允许存在，所以按分句检查，带否定词的分句放行。
 */
const BANNED: Array<{ label: string; test: RegExp }> = [
  { label: '固定四步 例子→规则', test: /例子\s*→\s*规则/ },
  { label: '固定顺序 原文→定义', test: /原文\s*→\s*定义/ },
  { label: '固定顺序 定义→机制', test: /定义\s*→\s*机制/ },
  { label: '先直接回答', test: /先直接回答/ },
  { label: '一句话总结', test: /一句话总结/ },
  { label: '先复述这段原文', test: /先复述这段原文/ },
  { label: '默认细讲', test: /默认细讲/ },
  { label: '按定义、机制、例子展开', test: /按定义、机制、例子/ },
  { label: '四段式', test: /四段式/ },
  { label: '走四步', test: /走四步/ },
  { label: '先给定义，再举例子', test: /先给定义，再举/ },
  { label: '栏目名 例子：', test: /例子：/ },
  { label: '栏目名 规则：', test: /规则：/ },
  { label: '栏目名 反例：', test: /反例：/ },
  { label: '栏目名 一句话：', test: /一句话：/ },
  { label: '栏目名 补充：', test: /(?<!学生)补充：/ },
  { label: '栏目名 补充一句：', test: /补充一句：/ },
  { label: '栏目名 停一下：', test: /停一下：/ },
  { label: '栏目名 看第 X 页：', test: /看第 X 页：/ },
  { label: '只让学生翻页', test: /翻回第 X 页看那句/ },
]

const NEGATIONS = [
  '不要', '不许', '不得', '禁止', '不能', '不再', '不必', '不用', '无需', '避免',
  '不写', '不加', '不按', '不套', '不固定', '别把', '别写', '别按', '别用', '别再', '别套',
]

/** 按分句看：只有“肯定句里出现模板”才算回退，禁止模板的否定句不算。 */
function violationsIn(text: string): string[] {
  const hits = new Set<string>()
  for (const clause of text.split(/[。！？；\n，,]/)) {
    if (NEGATIONS.some((word) => clause.includes(word))) continue
    for (const banned of BANNED) {
      if (banned.test.test(clause)) hits.add(banned.label)
    }
  }
  return [...hits]
}

const PROMPT_SOURCES = [
  'src/ai/prompt.ts',
  'src/images/service.ts',
  'src/study/continuous.ts',
  'src/study/digest.ts',
  'src/study/pagewise.ts',
  'src/study/prompt.ts',
  'src/study/tools.ts',
  'src/teaching/habits.ts',
]

describe('提示词自然化护栏', () => {
  test('扫描器能抓到模板句，也放过“不要写模板”的否定句', () => {
    expect(violationsIn('请先直接回答，再给例子 → 规则 → 反例，最后一句话总结。')).toEqual(
      expect.arrayContaining(['先直接回答', '固定四步 例子→规则', '一句话总结']),
    )
    expect(violationsIn('不要写“先直接回答：/例子：/规则：/反例：/一句话：”这类栏目名。')).toEqual([])
    expect(violationsIn('不要固定按“原文 → 定义 → 例子 → 反例 → 总结”组织。')).toEqual([])
  })

  test('提示词源码不再写死讲解栏目或固定顺序', () => {
    const violations: string[] = []
    for (const file of PROMPT_SOURCES) {
      const content = fs.readFileSync(path.join(process.cwd(), file), 'utf8')
      content.split(/\r?\n/).forEach((line, index) => {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return
        for (const label of violationsIn(line)) violations.push(`${file}:${index + 1} 「${label}」`)
      })
    }
    expect(violations).toEqual([])
  })

  test('课堂提示词在所有技能下都不再出现固定栏目', () => {
    const unit: StudyUnit = {
      id: 'u1',
      ordinal: 0,
      title: '第一讲',
      source: '第 1 页',
      minutes: 10,
      keyPoints: ['Rank 是一组颗粒'],
      segments: [{ source: 'Rank 是一组颗粒', explain: '讲解', check: '' }],
    }
    const skills: Array<Exclude<StudySkill, 'auto'>> = [
      'diagnose', 'explain', 'socratic', 'quiz', 'error', 'review', 'teachback',
    ]
    const cases: Array<{ question: string; skill?: Exclude<StudySkill, 'auto'> }> = [
      { question: '什么是 Rank' },
      { question: '详细讲这一段：Rank 是一组颗粒' },
      { question: '我还是没听懂，帮我展开讲一下' },
      ...skills.map((skill) => ({ question: '这一段怎么理解', skill })),
    ]
    for (const item of cases) {
      const prompt = buildStudyChatPrompt({
        overview: '这门课讲内存与 Rank',
        outline: ['第一讲'],
        units: [unit],
        unit,
        messages: [],
        question: item.question,
        habits: DEFAULT_HABITS,
        skill: item.skill,
      })
      expect(
        violationsIn(`${prompt.system}\n${prompt.user}`),
        `question=${item.question} skill=${item.skill ?? 'explain'}`,
      ).toEqual([])
    }
  })

  test('备课、总结、题测、复述和反馈提示词同样不推固定结构', () => {
    const unit: StudyUnit = {
      id: 'u1',
      ordinal: 0,
      title: '第一讲',
      source: '第 1 页',
      minutes: 10,
      keyPoints: ['Rank 是一组颗粒'],
      segments: [{ source: 'Rank 是一组颗粒', explain: '讲解', check: '' }],
    }
    const pages = {
      pages: [{ number: 1, label: '【第 1 页】', text: 'Rank 是一组颗粒' }],
      range: '第 1 页',
    }
    const prompts: Array<{ name: string; text: string }> = [
      {
        name: 'plan',
        text: (() => {
          const prompt = buildStudyPlanPrompt({
            title: '计组',
            subject: '计组',
            material: 'Rank 是一组颗粒',
            habits: DEFAULT_HABITS,
            truncated: false,
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'summary',
        text: (() => {
          const prompt = buildStudySummaryPrompt({
            title: '计组', overview: '总览', units: [unit], messages: [], checks: [],
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'teacher-note',
        text: (() => {
          const prompt = buildTeacherNotePrompt({
            teacherName: '老师', title: '计组', overview: '总览', units: [unit], messages: [], checks: [],
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'check-feedback',
        text: (() => {
          const prompt = buildCheckFeedbackPrompt({
            question: 'Rank 是什么', answer: '一组颗粒', source: 'Rank 是一组颗粒', explain: '讲解',
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'summary-tool',
        text: (() => {
          const prompt = buildStudySummaryToolPrompt({ title: '计组', material: 'Rank 是一组颗粒', unit, habits: DEFAULT_HABITS })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'quiz',
        text: (() => {
          const prompt = buildStudyQuizPrompt({ title: '计组', material: 'Rank 是一组颗粒', unit, habits: DEFAULT_HABITS })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'quiz-grade',
        text: (() => {
          const prompt = buildStudyQuizGradePrompt({
            title: '计组',
            material: 'Rank 是一组颗粒',
            unit,
            questions: [{ id: 'q1', prompt: 'Rank 是什么', source: 'Rank 是一组颗粒' }],
            answers: [{ questionId: 'q1', answer: '一组颗粒' }],
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'teachback',
        text: (() => {
          const prompt = buildStudyTeachbackPrompt({ title: '计组', material: 'Rank 是一组颗粒', unit, answer: 'Rank 是一组颗粒' })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'lecture',
        text: (() => {
          const prompt = buildLecturePrompt({
            title: '计组', subject: '计组',
            blocks: [{ kind: 'page', text: 'Rank 是一组颗粒' }],
            habits: DEFAULT_HABITS,
          })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      { name: 'digest', text: buildDigestPrompt({ index: 0, range: '第 1 页', text: 'Rank 是一组颗粒' }) },
      {
        name: 'page-plan',
        text: (() => {
          const prompt = buildPagePlanPrompt({ title: '计组', subject: '计组', batch: pages, habits: DEFAULT_HABITS })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
      {
        name: 'continuous',
        text: (() => {
          const prompt = buildContinuousPrompt({ title: '计组', subject: '计组', batch: pages, habits: DEFAULT_HABITS })
          return `${prompt.system}\n${prompt.user}`
        })(),
      },
    ]
    for (const item of prompts) {
      expect(violationsIn(item.text), item.name).toEqual([])
    }
  })
})
