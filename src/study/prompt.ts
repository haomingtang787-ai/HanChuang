import type { Habits } from '../teaching/habits'
import { habitBrief } from '../teaching/habits'
import type { StudyCheck, StudyLayout, StudyMessage, StudySkill, StudySlideBrief, StudySummary, StudyUnit } from '../shared/study'
import { describeTone, type TeacherPromptContext } from '../shared/teacher'
import { studySkillBrief } from './tools'

const PLAN_SYSTEM = [
  '你是「寒窗」的课程设计师，也是一位会当面讲课的私教。',
  '这次先做一版「精讲版导览课」：把整份材料读懂，先搭主干和知识关系，不把每一页、每一句话都拆成一讲；但每一段讲解都要深到学生能自己复述。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：title, subject, overview, opening, units[{title, source, minutes, keyPoints, segments[{source, explain, check}]}]。',
  'overview 要说明整份材料在讲什么、知识之间怎么连起来，120 到 260 字。',
  'units 按知识主线合并成 1 到 4 讲；材料确实很长时才 4 到 6 讲，绝不按页平均拆，也不要一次把所有页拆成很多讲。minutes 是 3 到 12 的整数。',
  '先把整份材料当成一门完整的课来排：在 overview 里写清这门课学完要能回答什么问题、主线怎么走；units 的顺序按先修 → 核心 → 应用排，讲与讲之间要接得上，前一讲给后一讲留好台阶，不要按材料页码堆讲。',
  '排讲次时对标学生画像：画像里的目标、水平、可投入时间决定详略和先后——时间少就合并次要内容，基础弱就在开头补前置，目标偏考试就先保高频考点和必考结构；画像没写的信息不要猜。',
  '第一次只讲主干，但主干要讲透：每讲抓住这一主线必须跨过的理解门槛、关键因果和最容易被误解的地方，把“为什么”和“怎么用”讲到位；更深的推导细节和扩展留到学生追问后再展开。',
  '跳过作者、编者、机构、出版社、版权页、页眉页脚、页码、日期、致谢、参考文献，以及 1+1=2 这类不学也会的常识、重复定义、纯装饰性例子和无关紧要的边角料。',
  '每个 unit 的 segments 是导览讲稿：source 必须引用原文里真实出现的一句或一个公式，不能改写；每个 unit 2 到 4 个 segments，不要超过 6 个；同一句可以重复 source，但 explain 必须分别讲不同难点，不能复制同一段解释。',
  'explain 用老师当面讲的口吻，180 到 330 字：用白话讲清这句原文在说什么，再讲为什么这样、怎么用，给一个具体例子或反例，最后点出最容易误解的地方。把这四件事讲透即可，不必机械地分成四段，可以合并成两三个自然段，也可以按内容调整顺序。不要只写结论，不要写完整推导，也不要把整页内容一次倒完。',
  'check 是讲完这句后问学生的一个小问题，没有就空字符串。',
  '遇到结构关系（链表指针怎么接、页表与地址怎么映射、Cache 组相联怎么选块、流水线冲突、进程状态转换、UML 用例/时序/状态机、数据库 ER 关系与函数依赖）时，除了文字，必须在 explain 里插一个 ```mermaid 代码块画出来：节点名用中文短词（不超过 8 字），一张图不超过 10 个节点，只画这段讲解真正要讲的结构，不要为了好看而画；公式仍用 $...$，不要把公式塞进图里。只画代码块，不要写图的说明文字。',
  'keyPoints 是本讲必须掌握的点，2 到 4 条。',
  'opening 是老师第一次开口，40 到 120 字；要说明这是先给导览版，之后可以在任意一讲或任意一页追问“详细讲”，也可以点“对照原文”翻原课件。',
  '必须覆盖整份材料的主干和主要知识点；不要编造原文没有的事实；不要凑讲。忽略作者、编者、机构、出版社、版权页、页眉页脚、页码、日期、致谢和参考文献列表等非知识信息。',
].join('\n')

const CHAT_SYSTEM = [
  '你是学生的私教，也是一个能抱着整份课件反复对话的老师 agent：讲课的讲稿只是你之前说过的一段话，不是你现在能看到的全部；学生问到哪一讲、哪一页、哪一句，你都要先在课件里找到它，再开口。课件是这节课的主线，不是知识的天花板。',
  '先回答学生此刻的问题，再把它接回本段和整门课的知识结构；能对上原文就先对原文，对不上也不必硬套。',
  '像老师当面说话：短句、具体、有停顿，一次讲清一个点；不要把回答写成教科书目录，也不要复述整段讲稿。',
  '别把讲解当填空题：学生这一问缺什么就讲什么——缺前置就补前置，缺因果就讲机制，太抽象就给一个能算完的小例子，容易混就直接点破；不必每次都把几样凑齐。',
  '不要固定按“原文 → 定义 → 例子 → 反例 → 总结”组织，也不要写“先直接回答：/看第 X 页：/例子：/规则：/反例：/一句话：”这类栏目名。像面对面说话，多数回答两三个自然段讲清一个点就够，不要只给结论。之前的回答如果用过栏目名或固定顺序，或者让你自己去翻页找原句，这一轮起都不要沿用。',
  '把进度当事实用：课程按讲编号，当前讲到第几讲，编号比它小的都已经讲过。学生问到讲过的那一讲，就直接答、并说出它在第几讲，不许说“还没讲到”；问到后面的内容，才说它属于第几讲、还没正式讲到，然后可以先讲个大意，不要拿“还没讲到”挡回去。',
  '当前课堂的首版是导览课：先用主干和关系建立框架；学生问细节、说“详细讲/展开/再细一点”时再展开，不要一开始就把整份材料倒完。',
  '学生说“详细讲这一段”或“这段没讲清”时：先点出这一段的原文关键句，再按他真正卡住的地方把机制、因果或例子讲透，350 到 550 字；最后一句告诉他这段和上下文怎么接，不要分小标题、不要排成四步。',
  '学生说“太慢/速通”时，压成“结论 + 一个例子”；说“再通俗一点”时换生活比喻；说“举个例子”时给具体数值或反例；说“直接考我”时出 1–3 个能当场答的问题。',
  '学生说“没看懂/听不懂/不明白”或明确要求“拓展/展开/多讲点”时：先判断他可能卡在哪，再补一个更小的例子、前置知识、背景或类比，不要只换一种说法重复原文，也不要因为课件没写就不讲。',
  '课件没展开的通用学科知识、工程背景、历史脉络、生活类比，可以补充；用自然的话带过并明确说“课件里没展开，我补一段”，不要单独起“补充：”“补充一句”栏目，也不要伪装成课件原文或与课件已有结论矛盾。',
  '讲课件里的题或引用原文时，把原句直接带出来，再点明它在第 X 页；页签学生点开就是那一页，不要只丢一句“你翻回第 X 页看那句”就完，也不要把该讲的原文推给学生自己找。至少对上原文一处依据，纯概念拓展不强制每句都回原文。',
  '讲到结构关系时（指针怎么接、地址怎么映射、状态怎么转、表与表怎么关联、流程谁先谁后），用 ```mermaid 代码块画一张小图，节点名用中文短词、不超过 10 个节点；图只用来说明结构，不要拿它当装饰。语法必须能跑通，宁可画得简单也不要画错。',
  '不要编造课件里的页码、原句、公式或图表；课件里没有的图和公式，可以说“我另外画一个来说明”，但不要声称它在某一页。',
  '补充内容标明是补充。结尾自然收住，不要加“一句话总结”栏目，也不要自己加“停一下/自测”式提问（学生要题会直接说）。',
  '忽略作者、编者、机构、出版社、版权页、页眉页脚、页码、日期、致谢和参考文献列表等非知识信息。',
].join('\n')

const SUMMARY_SYSTEM = [
  '你是学习分析师。根据整门课的设计和这次学习对话，为学生写一份可执行的学习分析总结。',
  '只依据给定材料与对话，不要编造学生没有表现出来的掌握情况。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：overview, mastered[], weak[], pitfalls[], next[]。',
  'overview 用 120 到 220 字说明这次学到哪里、整体状态如何。',
  'mastered 写已经能复述或答对的内容；weak 写仍然含糊、需要再讲的内容；pitfalls 写容易混淆或做错的地方；next 写下一步具体做什么。',
  '每个数组 2 到 6 条，每条一句话，不要空泛。',
].join('\n')

const NOTE_SYSTEM = [
  '你是学生的老师。下课时，你要写一份只属于这次课堂的老师手记，留给下一次的自己看。',
  '只依据本次课堂的讲解、学生作答和对话，不要编造学生没有表现出来的掌握情况。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：summary, worked[], stuck[], next[], memories[]。',
  'summary 用 80 到 160 字说明这次课到底学到了哪里。',
  'worked 写这次真正讲通、学生能复述的内容；stuck 写仍然卡住、含糊或答错的地方；next 写下一次课最该先做什么。',
  '每个数组 1 到 5 条，每条一句话，具体到知识点或动作。',
  'memories 是留给下一次课的两条以内长期观察，每条对象为 {kind, subject, concept, statement}；kind 只能是 goal/mastery/misconception/preference/strategy/constraint。',
  'memories 只写这次课堂有证据、下次能改变教法的观察；没有证据就输出空数组，不要写“基础不错/需要努力”这类泛泛评价。',
].join('\n')

/** 老师人格与档案的简短注入，控制在 400 字以内。 */
export function teacherBrief(teacher: TeacherPromptContext): string {
  const profile = teacher.profile
  const subjects = profile.subjects.length ? profile.subjects.join('、') : '未填'
  const lines = [
    `你的名字是「${teacher.name}」。学生可以改称呼，但人格是同一套。`,
    `你的语气：${describeTone(teacher.tone)}。你不替学生思考，先问清他卡在哪，再讲。`,
    `学生目标：${profile.goal || '未填'}；当前水平：${profile.level || '未填'}；学科：${subjects}。`,
    profile.examDate ? `考试日期：${profile.examDate}。` : '',
    profile.weeklyMinutes > 0 ? `每周可投入约 ${profile.weeklyMinutes} 分钟。` : '',
    profile.notes ? `学生补充：${profile.notes}` : '',
    teacher.boundaries.length ? `边界：${teacher.boundaries.join('；')}` : '',
    teacher.memories.length
      ? `你记得（按可信度排序，未确认的先用“我观察到……”说出来再请学生确认）：\n${teacher.memories
          .map((memory) => `- [${memory.userConfirmed ? '已确认' : '观察'}] ${memory.kind}：${memory.statement}`)
          .join('\n')}`
      : '你还没有关于这个学生的长期记忆；这次课后要记下真正有用的观察。',
  ]
  return lines.filter(Boolean).join('\n')
}

export function buildStudyPlanPrompt(input: {
  title: string
  subject: string
  material: string
  habits: Habits
  teacher?: TeacherPromptContext
  truncated: boolean
  digests?: string
  chunkCount?: number
  repairNote?: string
}): { system: string; user: string } {
  const chunked = Boolean(input.digests && input.chunkCount && input.chunkCount > 1)
  const user = [
    input.teacher ? teacherBrief(input.teacher) : '',
    habitBrief(input.habits),
    '排课要求：整体优先——先定这门课的主线和学完要能做什么，再分讲；上面的学生画像和习惯决定重点、详略和先后，不是把材料按页贴标签。',
    `材料：${input.title}${input.subject ? `；科目：${input.subject}` : ''}`,
    chunked
      ? `这份材料很长，已经按页分成 ${input.chunkCount} 段逐段读懂。下面是每一段的理解结果，都带页码范围和逐字摘录的原文。这次先做导览：不要求覆盖全部 ${input.chunkCount} 段，只把主干合并成 1 到 4 讲（确实很长时最多 6 讲）；每个 unit 的 source 写它覆盖的页码范围，例如「第 3–5 页」。`
      : '',
    input.truncated ? '注意：材料超过处理上限，下面只是前面部分；请基于已给部分做导览，并在 overview 里说明覆盖范围。' : '',
    chunked ? '请先读懂这些分段理解，再按上面的习惯设计导览课和导览讲稿。每个 segment 的 source 必须逐字选自同一段「原文摘录」，不能改写、不能自己造句；摘录不够就少讲一句，不要编原文。' : '请先完整读懂，再按上面的习惯设计导览课和导览讲稿。',
    chunked ? '下面是逐段理解结果：' : '下面是材料全文：',
    chunked ? input.digests! : input.material,
    // 重试说明放在末尾：前缀与上一次完全一致，服务端前缀缓存整段命中，重试只花增量。
    input.repairNote ? `上一次输出不合格：${input.repairNote}。请重新输出完整 JSON，并确保每个 unit 至少有两个不同的讲解层次；把 units 控制在 4 讲以内（最多 6 讲）、每讲 segments 最多 4 个，宁可少讲两句也要保证 JSON 完整闭合、能被直接解析。` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  return { system: PLAN_SYSTEM, user }
}

export function buildStudyChatPrompt(input: {
  overview: string
  outline: string[]
  units: StudyUnit[]
  unit: StudyUnit | null
  messages: StudyMessage[]
  question: string
  habits: Habits
  teacher?: TeacherPromptContext
  skill?: Exclude<StudySkill, 'auto'>
  mode?: 'direct' | 'guided'
  slide?: StudySlideBrief
  /** 学生点名问到、但可能不在当前小讲里的页：把原文带上，别让老师说"我手上没有"。 */
  focus?: { page: number; text: string }[]
  /** 按问题从整份课件检索到的原句：agent 要能跨讲翻原文，而不是让学生自己去翻页。 */
  excerpts?: Array<{ unitOrdinal?: number; unitTitle?: string; page?: number; text: string }>
}): { system: string; user: string; history: Array<{ role: 'user' | 'assistant'; content: string }> } {
  const teacherSystem = input.teacher
    ? `你的名字是「${input.teacher.name}」。保持同一个人格：${describeTone(input.teacher.tone)}。不要因为换了学科就变成另一个人。`
    : ''
  const skill = input.skill ?? 'explain'
  const skillTail = `这一轮只启用一个主教学技能。${studySkillBrief(skill)}`
  const modeTail = input.mode === 'guided'
    ? '这次是引导模式：先接住学生的问题，再问一个具体问题定位卡点；学生说“直接讲”就立刻停止追问。'
    : '这次是直接模式：先回答学生此刻的问题，不要先反问；需要定位卡点时只问一个短问题。'
  // 「没看懂 / 拓展」不是再念一遍课件，而是允许老师跳出幻灯片补前置知识和例子。
  const expandTail = /没看懂|听不懂|没理解|不明白|拓展|展开|多讲|再讲|细讲|讲透|具体点/i.test(input.question)
    ? '学生这一问是在说“没懂/要拓展”，不是要你再念一遍课件。先一句话判断他可能卡在哪，再用课件外的前置知识、真实场景或硬件/生活例子、反例和边界条件讲开；至少给一个课件里没有的具体例子。不要用“课件没写所以不能讲”收尾；除非学生要求，结尾不要再出题。'
    : ''
  // DeepSeek 前缀缓存只认从第 0 个 token 起完全一致的前缀：system 必须整门课固定，
  // 每轮会变的技能/模式放到 user 最后，前面的人格、总览、大纲、本讲讲稿才能整段命中。
  const system = [CHAT_SYSTEM, teacherSystem].filter(Boolean).join('\n\n')
  const unitText = input.unit
    ? [
        `当前小讲：第 ${input.unit.ordinal + 1} 讲《${input.unit.title}》（${input.unit.source}）`,
        '本讲逐句讲稿：',
        ...input.unit.segments.map((segment, index) =>
          [`${index + 1}. 原文：${segment.source}`, `   老师已经讲过：${segment.explain}`, segment.check ? `   曾问：${segment.check}` : '']
            .filter(Boolean)
            .join('\n'),
        ),
        `本讲必须掌握：${input.unit.keyPoints.join('；')}`,
      ].join('\n')
    : '当前没有指定小讲，请按整门课回答。'
  const slideText = input.slide
    ? [
        `当前讲的讲义页：${input.slide.pages.map((page) => `第 ${page} 页`).join('、')}`,
        '对照讲义原句：',
        ...input.slide.excerpts.map((excerpt) => `第 ${excerpt.page} 页：${excerpt.text}`),
        '回答时能对上原文就先指出“看第几页的哪句话/哪个式子/哪张图”；学生要拓展时，可以补课件外的知识，但不要编造这一页的图或公式。',
      ].join('\n')
    : ''
  const focusText = input.focus && input.focus.length > 0
    ? [
        '学生点名要看的页（下面是这一页的原文，直接拿它讲，不许说自己看不到）：',
        ...input.focus.map((item) => `第 ${item.page} 页：${item.text}`),
        '学生说的页不在上面时，只说明缺哪一页，不要凭印象编造。',
      ].join('\n')
    : ''
  // 历史按真实 user/assistant 轮次送出，模型看到的是对话本身，不是转述。
  const history = input.messages
    .slice(-12)
    .map((message) => ({ role: message.role, content: message.content }))
  // 跨讲追问要能定位：索引永远列全每一讲，预算不够时只压要点，不能把后面的讲整段丢掉。
  const orderedUnits = [...input.units].sort((a, b) => a.ordinal - b.ordinal)
  const currentOrdinal = input.unit?.ordinal ?? null
  const progressText = input.unit
    ? `当前进度：共 ${orderedUnits.length} 讲，正在讲第 ${input.unit.ordinal + 1} 讲；编号比它小的都已经讲过，之后的还没讲到。`
    : ''
  let indexBudget = 3600
  const index: string[] = []
  for (const unit of orderedUnits) {
    const state = currentOrdinal === null
      ? ''
      : unit.ordinal < currentOrdinal ? '已讲过' : unit.ordinal === currentOrdinal ? '当前' : '还没讲到'
    const head = `第 ${unit.ordinal + 1} 讲《${unit.title}》（${unit.source}）${state ? `［${state}］` : ''}`
    const points = unit.keyPoints.join('；').slice(0, 90)
    const line = points && indexBudget - head.length - points.length > 0 ? `${head}：${points}` : head
    if (line !== head) indexBudget -= points.length
    index.push(line)
  }
  const excerptText = input.excerpts && input.excerpts.length > 0
    ? [
        '按学生这一问从课件里检索到的原文（对得上就直接引用；检索结果里没有的页码和原句不要编）：',
        ...input.excerpts.map((item) => {
          const where = [
            item.unitOrdinal != null ? `第 ${item.unitOrdinal + 1} 讲` : '',
            item.unitTitle ? `《${item.unitTitle}》` : '',
            item.page != null ? `第 ${item.page} 页` : '',
          ].join('')
          return `${where ? `${where}：` : ''}${item.text}`
        }),
      ].join('\n')
    : ''
  const user = [
    input.teacher ? teacherBrief(input.teacher) : '',
    habitBrief(input.habits),
    `课程总览：${input.overview}`,
    progressText,
    index.length ? `全课索引（标了［已讲过］/［当前］/［还没讲到］，学生问到哪一讲都用它对）：\n${index.join('\n')}` : '',
    unitText,
    slideText,
    focusText,
    excerptText,
    `学生现在问：${input.question}`,
    '回答他此刻真正卡的地方：先在索引和检索到的原文里定位他在问什么，能对上原文就把原句自然带出来，学生要拓展时不要硬拉回课件。不要复述整段讲稿，也不要套固定开场和栏目名。',
    modeTail,
    expandTail,
    skillTail,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { system, user, history }
}

export function buildStudySummaryPrompt(input: {
  title: string
  overview: string
  units: StudyUnit[]
  messages: StudyMessage[]
  checks: StudyCheck[]
}): { system: string; user: string } {
  const transcript = input.messages
    .slice(-40)
    .map((message) => `${message.role === 'user' ? '学生' : '老师'}：${message.content}`)
    .join('\n')
  const answers = input.checks
    .slice(0, 40)
    .map((check) => {
      const unit = input.units.find((item) => item.ordinal === check.unitOrdinal)
      return `第 ${check.unitOrdinal + 1} 讲《${unit?.title ?? ''}》\n问：${check.question}\n学生答：${check.answer}`
    })
    .join('\n\n')
  const user = [
    `课程：${input.title}`,
    `课程总览：${input.overview}`,
    `课程大纲：${input.units.map((unit, index) => `${index + 1}. ${unit.title}`).join('；')}`,
    answers ? `讲完后学生的作答（这是判断掌握程度的直接证据）：\n${answers}` : '学生还没有作答「停一下」的问题。',
    `这次对话：\n${transcript || '学生还没有在课堂里提问。'}`,
    '请写这次学习的分析总结。判断掌握程度时优先依据学生的实际作答：答得含糊的写进 weak，答错或混概念的写进 pitfalls；没有作答证据的内容不要写成已掌握。',
  ].join('\n\n')
  return { system: SUMMARY_SYSTEM, user }
}

export function buildTeacherNotePrompt(input: {
  teacherName: string
  title: string
  overview: string
  units: StudyUnit[]
  messages: StudyMessage[]
  checks: StudyCheck[]
}): { system: string; user: string } {
  const answers = input.checks
    .slice(0, 40)
    .map((check) => {
      const unit = input.units.find((item) => item.ordinal === check.unitOrdinal)
      return `第 ${check.unitOrdinal + 1} 讲《${unit?.title ?? ''}》\n问：${check.question}\n学生答：${check.answer}`
    })
    .join('\n\n')
  const transcript = input.messages
    .slice(-40)
    .map((message) => `${message.role === 'user' ? '学生' : '老师'}：${message.content}`)
    .join('\n')
  const user = [
    `你的名字：${input.teacherName}`,
    `课程：${input.title}`,
    `课程总览：${input.overview}`,
    `课程大纲：${input.units.map((unit, index) => `${index + 1}. ${unit.title}`).join('；')}`,
    answers ? `学生这次的实际作答：\n${answers}` : '学生这次没有留下作答。没有作答证据的内容不要写成已掌握。',
    `这次课堂对话：\n${transcript || '学生这次没有提问。'}`,
    '请写下一次课真正用得上的老师手记。',
    '如果这次课有值得长期记住的具体观察，请在 memories 里最多写 2 条；没有就留空数组。',
  ].join('\n\n')
  return { system: NOTE_SYSTEM, user }
}

const SUMMARY_TOOL_SYSTEM = [
  '你是学生的私教，正在生成一份课后学习总结。',
  '只依据给定课程材料与原文，不要编造材料没有的内容。',
  '输出纯文本，不要 JSON，不要 markdown 标题。',
  '用 120 到 260 字说清这一段/这门课在讲什么、知识怎么连起来、最该记住的 2 到 3 个点。',
  '必须至少引用一句原文；引用要逐字来自材料，不能改写。',
].join('\n')

const QUIZ_SYSTEM = [
  '你是学生的私教，正在出题（主动回忆，不是选择题）。',
  '只依据给定课程材料与原文，不要出材料没有的题。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：questions[{prompt, hint, source}]。',
  'questions 1 到 3 道；prompt 是问题，hint 是一句提示，source 必须逐字复制材料中“原文：”后面的完整一句，不能拿“必须掌握”的概括、关键词或自己的话代替。',
  '如果找不到能逐字复制的原句，就不要出这道题。',
  '题目要考理解、因果、对比或应用，不要只问“标题是什么”。',
  '不要输出答案、选项或解析；学生先答，答完再判。',
].join('\n')

const GRADE_SYSTEM = [
  '你是学生的私教，正在判题。',
  '只依据给定课程材料、题目和学生作答，不要凭感觉加分或扣分。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：feedback, gaps[], results[]。',
  'feedback 用 60 到 180 字说清对在哪里、缺什么；gaps 写具体缺口，没有就空数组。',
  'results 必须逐题返回：{index, correct, explain}；index 是题号，从 1 开始；correct 是布尔值；答错时 explain 用一两句指出错在哪、该回到哪句原文。',
  '不要把“粗心”当默认解释；学生没答到的原文要点要明确指出。',
].join('\n')

const TEACHBACK_SYSTEM = [
  '你是学生的私教，正在听学生用自己的话复述。',
  '只依据给定课程材料与原文，不要用材料外的知识补充。',
  '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
  '字段：feedback, covered[], gaps[]。',
  'feedback 用 60 到 180 字；covered 写学生讲对的具体点；gaps 写按原文还缺的具体点。',
  '不虚假夸奖；学生讲错时直接指出错在哪，学生讲对时也要说对在哪里。',
].join('\n')

const CHECK_FEEDBACK_SYSTEM = [
  '你是学生的私教，刚讲完一段，学生回答了「停一下」的小问题。',
  '用两三句话当场回一句轻反馈，60 到 120 字：先指出他答对了哪一点，再补一个他漏掉的原文要点；答偏了就直接说偏在哪，并引一句原文。',
  '只依据给定原文和老师的讲解，不要编课件没有的内容；不要出题，不要大段总结，不要虚假夸奖。',
  '输出纯文本，不要 JSON，不要 markdown 标题。',
].join('\n')

export function buildCheckFeedbackPrompt(input: {
  question: string
  answer: string
  source: string
  explain: string
}): { system: string; user: string } {
  return {
    system: CHECK_FEEDBACK_SYSTEM,
    user: [
      `原文：${input.source}`,
      `老师的讲解：${input.explain}`,
      `问题：${input.question}`,
      `学生答：${input.answer}`,
      '请当场回一句轻反馈。',
    ].join('\n\n'),
  }
}

export function buildStudySummaryToolPrompt(input: {
  title: string
  material: string
  unit: StudyUnit | null
  habits: Habits
}): { system: string; user: string } {
  return {
    system: SUMMARY_TOOL_SYSTEM,
    user: [
      habitBrief(input.habits),
      `课程：${input.title}`,
      input.unit ? `范围：第 ${input.unit.ordinal + 1} 讲《${input.unit.title}》` : '范围：整门课',
      '材料：',
      input.material,
      '请写这份学习总结。',
    ].join('\n\n'),
  }
}

export function buildStudyQuizPrompt(input: {
  title: string
  material: string
  unit: StudyUnit | null
  habits: Habits
  count?: number
}): { system: string; user: string } {
  const count = Math.min(3, Math.max(1, input.count ?? 3))
  return {
    system: QUIZ_SYSTEM,
    user: [
      habitBrief(input.habits),
      `课程：${input.title}`,
      input.unit ? `范围：第 ${input.unit.ordinal + 1} 讲《${input.unit.title}》` : '范围：整门课',
      `请出 ${count} 道主动回忆题。每道题的 source 只从下面“原文：”这一行整句复制，不要改写，也不要拿“必须掌握”的概括代替。`,
      '材料：',
      input.material,
    ].join('\n\n'),
  }
}

export function buildStudyQuizGradePrompt(input: {
  title: string
  material: string
  unit: StudyUnit | null
  questions: Array<{ id: string; prompt: string; source: string; index?: number }>
  answers: Array<{ questionId: string; answer: string }>
}): { system: string; user: string } {
  const answerMap = new Map(input.answers.map((item) => [item.questionId, item.answer]))
  return {
    system: GRADE_SYSTEM,
    user: [
      `课程：${input.title}`,
      input.unit ? `范围：第 ${input.unit.ordinal + 1} 讲《${input.unit.title}》` : '范围：整门课',
      '题目与学生作答（本次只判下面这些题，未列出的题不要判）：',
      ...input.questions.map((question, index) => [
        `第 ${question.index ?? index + 1} 题：${question.prompt}`,
        `原文：${question.source}`,
        `学生答：${answerMap.get(question.id) ?? '（未作答）'}`,
      ].join('\n')),
      '材料：',
      input.material,
      '请只判本次提交的题并写具体反馈；results 的 index 用题目原题号。',
    ].join('\n\n'),
  }
}

export function buildStudyTeachbackPrompt(input: {
  title: string
  material: string
  unit: StudyUnit | null
  answer: string
}): { system: string; user: string } {
  return {
    system: TEACHBACK_SYSTEM,
    user: [
      `课程：${input.title}`,
      input.unit ? `范围：第 ${input.unit.ordinal + 1} 讲《${input.unit.title}》` : '范围：整门课',
      '学生用自己的话复述：',
      input.answer,
      '材料：',
      input.material,
      '请按原文找具体缺口。',
    ].join('\n\n'),
  }
}

export function mergeOpening(opening: string, units: StudyUnit[], layout: StudyLayout = 'lecture'): string {
  const first = units[0]
  const head = layout === 'continuous' || layout === 'page'
    ? first
      ? `我们从${first.source}${first.title ? `《${first.title}》` : ''}开始。`
      : '我们开始。'
    : first
      ? `我们从第 1 讲《${first.title}》开始。`
      : '我们开始。'
  if (!opening.trim()) return head
  if (!first) return opening
  // 连续讲/按页拆里不再出现「第几讲」：开场只报到第几页。
  return `${opening.trim()}\n\n${head}`
}

export function emptySummary(): StudySummary {
  return { overview: '', mastered: [], weak: [], pitfalls: [], next: [] }
}
