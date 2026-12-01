import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LIMITS } from '../src/shared/constants'
import { parsePptxXml } from '../src/documents/parsers/pptx'
import { renderPptxSlides } from '../src/documents/parsers/pptxRender'

// 依赖 python scripts/make-80-page-pptx.py 现场生成的样本；没生成就跳过，
// 避免干净的机器（含 CI）上 `npm test` 因为缺文件而失败。
const sample = path.join(os.tmpdir(), 'desk-80-pages.pptx')

describe('80-page PPTX render smoke', () => {
  it.skipIf(!fs.existsSync(sample))('turns all 80 slides into readable page images', async () => {
    const file = sample
    const bytes = fs.readFileSync(file)
    const parsed = parsePptxXml(bytes, '11111111-1111-4111-8111-111111111111', LIMITS)
    expect(parsed.pages).toHaveLength(80)
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-80-render-'))
    const rendered = await renderPptxSlides({ bytes, pages: parsed.pages, workDir: work, limits: LIMITS })
    expect(rendered.pages).toHaveLength(80)
    expect(rendered.pages.every((page) => page.imagePath && fs.existsSync(page.imagePath))).toBe(true)
    expect(rendered.pages[0]?.width).toBe(1280)
    expect(rendered.pages[0]?.height).toBe(720)
    fs.copyFileSync(rendered.pages[0]!.imagePath!, path.join(os.tmpdir(), 'desk-80-preview.png'))
    fs.rmSync(work, { recursive: true, force: true })
  })
})
