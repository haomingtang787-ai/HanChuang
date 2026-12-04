import { describe, expect, test } from 'vitest'
import { bestSharedTerm, relatedStudyExcerpts } from '../src/study/tools'
import type { StudyUnit } from '../src/shared/study'

function unit(ordinal: number, title: string, source: string): StudyUnit {
  return {
    id: `u${ordinal}`,
    ordinal,
    title,
    source: `第 ${ordinal + 1} 页`,
    minutes: 5,
    keyPoints: [`${title}的要点`],
    segments: [{ source, explain: `${title}的讲解`, check: '' }],
  }
}

const units: StudyUnit[] = [
  unit(0, '进程与线程', '进程是资源分配的基本单位。'),
  unit(1, '流水线', '流水线把一条指令拆成多个阶段。'),
  unit(13, '多通道', '多通道是指同一时刻有多路数据在传输。'),
  unit(14, '中断', '中断让处理器暂停当前程序去处理外设请求。'),
]

describe('聊天跨讲检索', () => {
  test('学生问后面讲次的概念时，能从整份课件里翻出原句', () => {
    const matches = relatedStudyExcerpts(units, '多通道是什么意思？')
    expect(matches[0]?.unitOrdinal).toBe(13)
    expect(matches[0]?.unitTitle).toBe('多通道')
    expect(matches[0]?.source).toContain('同一时刻有多路数据在传输')
  })

  test('只问疑问词时不硬凑相关原文', () => {
    expect(relatedStudyExcerpts(units, '为什么？')).toEqual([])
    expect(relatedStudyExcerpts(units, '我还是没听懂')).toEqual([])
  })

  test('英文术语按词边界命中，不把 value 里的 alu 当成 ALU', () => {
    const promptUnits = [unit(0, 'ALU', 'ALU 负责算术与逻辑运算。'), unit(1, '寄存器', 'value 是变量的值。')]
    const matches = relatedStudyExcerpts(promptUnits, 'ALU 是什么')
    expect(matches).toHaveLength(1)
    expect(matches[0]?.unitTitle).toBe('ALU')
  })

  test('原页句子能定位到问句里的关键词，供老师直接引用', () => {
    const run = bestSharedTerm('第 41 页那句多通道是怎么说的？', '多通道是指同一时刻有多路数据在传输。')
    expect(run?.term).toContain('多通道')
  })
})
