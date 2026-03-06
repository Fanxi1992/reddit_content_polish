export type PromptTemplate = {
  id: string
  title: string
  description: string
  category: string
  content: string
}

export const promptTemplates: PromptTemplate[] = [
  {
    id: 'topic-angles',
    title: 'Reddit Post 选题策划',
    description: '为目标产品拆出更自然的内容切入角度，避免广告感过重。',
    category: 'Planning',
    content: `你现在是 Reddit 内容营销编辑，请围绕【产品名称】为【目标用户】策划 8 个适合发在【Subreddit 名称】的 post 选题。

要求：
1. 每个选题都要自然，不能像硬广。
2. 写清楚选题角度、适合讨论的场景、为什么适合这个 subreddit。
3. 标出最可能引发互动的 3 个选题。
4. 结合【核心卖点】与【限制条件】控制表达边界。`,
  },
  {
    id: 'subreddit-adapt',
    title: 'Subreddit 适配改写',
    description: '把已有文案改成更贴近指定社区语感和规则的版本。',
    category: 'Editing',
    content: `请将下面这段原始文案改写成适合发布在【Subreddit 名称】的 Reddit post。

原始文案：
【粘贴原始文案】

要求：
1. 保留【核心卖点】但降低营销感。
2. 语言风格符合【社区语气描述】。
3. 避开【禁止表达/敏感点】。
4. 输出标题 + 正文，并说明改写策略。`,
  },
  {
    id: 'soft-sell-post',
    title: '软性推广主贴生成',
    description: '生成更像真实用户分享的主贴草稿，适合冷启动测试。',
    category: 'Drafting',
    content: `请为【产品名称】写一篇适合 Reddit 的软性推广主贴，发帖目标是【营销目标】。

背景信息：
- 目标用户：【目标用户】
- 使用场景：【使用场景】
- 核心卖点：【核心卖点】
- 不能出现的内容：【限制条件】

要求：
1. 语气像真实用户经验分享。
2. 不要过度吹捧，不要像广告。
3. 提供 1 个标题和 2 个不同风格的正文版本。
4. 如果有明显踩雷风险，请先提醒。`,
  },
  {
    id: 'comment-replies',
    title: '评论区互动回复',
    description: '为不同评论立场生成自然回复，适合运营同学批量处理。',
    category: 'Engagement',
    content: `请针对下面这些 Reddit 评论，为【产品名称】生成自然、不生硬的回复草稿。

产品背景：
- 产品名称：【产品名称】
- 核心卖点：【核心卖点】
- 品牌语气：【品牌语气】

评论列表：
【粘贴评论内容】

要求：
1. 区分支持、中立、质疑、负面 4 类评论。
2. 每条评论给出 1 个可直接回复的版本。
3. 优先引导讨论，不要硬推产品。
4. 避免重复句式。`,
  },
  {
    id: 'risk-rewrite',
    title: '高风险营销语降敏',
    description: '把明显像广告的话术降敏，转成更适合 Reddit 的表达。',
    category: 'Editing',
    content: `请把下面这段营销味过重的内容降敏改写，使其更适合 Reddit 社区环境。

原文：
【粘贴原文】

要求：
1. 保留关键信息【核心卖点】。
2. 删除或弱化硬广、夸张承诺、命令式 CTA。
3. 输出“原句问题分析” + “改写后版本”。
4. 如果某些表达仍然危险，请单独标出来。`,
  },
  {
    id: 'ab-hooks',
    title: 'A/B 标题与开头',
    description: '为同一主题生成多组标题和首段，用于测试点击与互动。',
    category: 'Experiment',
    content: `围绕【主题】和【产品名称】，生成适合 Reddit 的 A/B 内容开头方案。

要求：
1. 给出 6 个标题。
2. 给出 3 个不同风格的首段：问题型、经验型、争议讨论型。
3. 风格要符合【Subreddit 名称】。
4. 每个版本都说明适合吸引哪类用户。`,
  },
  {
    id: 'negative-reply',
    title: '负面评论回复草稿',
    description: '处理质疑、吐槽和不信任情绪，避免回复升级冲突。',
    category: 'Engagement',
    content: `请为以下负面评论写回复草稿，目标是在不引战的前提下缓和情绪，并自然传达【产品名称】的真实价值。

负面评论：
【粘贴评论】

要求：
1. 先共情，再澄清。
2. 不要防御性过强。
3. 如果不适合回复，要明确指出“建议不回复”。
4. 输出 2 个版本：克制版、友好版。`,
  },
  {
    id: 'compress-comment',
    title: '长文压缩成自然评论',
    description: '把长段说明压成更像 Reddit 真人会发的评论版本。',
    category: 'Editing',
    content: `请将下面这段较长的产品说明，压缩成 3 条更自然的 Reddit 评论。

原始内容：
【粘贴长文内容】

要求：
1. 每条评论都不超过【字数限制】。
2. 保留【核心卖点】。
3. 语气自然、像真人，不像 PR。
4. 其中 1 条偏经验分享，1 条偏建议，1 条偏讨论引导。`,
  },
]
