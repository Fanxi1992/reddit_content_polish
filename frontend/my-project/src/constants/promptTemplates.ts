import deAiToneTemplate from '../prompts/de-ai-tone.md?raw'
import narrativeReframeTemplate from '../prompts/narrative-reframe.md?raw'

export const templateCategoryMeta = {
  去AI味道: {
    title: '去AI味道',
    description: '保留原有切入角度，重点清掉 AI 润色感、企业腔和过度工整的表达。',
  },
  重新改变叙事: {
    title: '重新改变叙事',
    description: '当原稿的切入口太像产品说明时，改从用户困境、争议点或行业观察切入。',
  },
} as const

export type PromptTemplateCategory = keyof typeof templateCategoryMeta

export type PromptTemplate = {
  id: string
  title: string
  description: string
  category: PromptTemplateCategory
  content: string
}

export const promptTemplates: PromptTemplate[] = [
  {
    id: 'de-ai-tone',
    title: '资深 Redditor 去润色模板',
    description: '保留原叙事方向，专注把 AI 味、营销味和排版味压下去。',
    category: '去AI味道',
    content: deAiToneTemplate,
  },
  {
    id: 'narrative-reframe',
    title: 'Reddit 叙事重构模板',
    description: '用于帖子被删后的复盘与重写，先判断删帖原因，再决定轻改还是重构叙事。',
    category: '重新改变叙事',
    content: narrativeReframeTemplate,
  },
]
