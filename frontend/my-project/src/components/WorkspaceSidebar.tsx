import type { PromptTemplate } from '../constants/promptTemplates'
import type { PersonalPrompt, PromptCategory } from '../types/workspace'

type TemplateSection = {
  category: string
  meta: {
    title: string
    description: string
  }
  templates: PromptTemplate[]
}

type PersonalTemplateGroup = {
  category: PromptCategory
  prompts: PersonalPrompt[]
}

type WorkspaceSidebarProps = {
  currentEmployeeId: string
  templatePanel: 'official' | 'personal'
  panelError: string | null
  templateSections: TemplateSection[]
  groupedPersonalTemplates: PersonalTemplateGroup[]
  personalCategories: PromptCategory[]
  onPanelChange: (panel: 'official' | 'personal') => void
  onApplyTemplate: (content: string) => void
  onCreateCategory: () => void
  onCreatePrompt: () => void
  onRenameCategory: (category: PromptCategory) => void
  onDeleteCategory: (category: PromptCategory) => void
  onEditPrompt: (prompt: PersonalPrompt) => void
  onDeletePrompt: (prompt: PersonalPrompt) => void
}

export default function WorkspaceSidebar({
  currentEmployeeId,
  templatePanel,
  panelError,
  templateSections,
  groupedPersonalTemplates,
  personalCategories,
  onPanelChange,
  onApplyTemplate,
  onCreateCategory,
  onCreatePrompt,
  onRenameCategory,
  onDeleteCategory,
  onEditPrompt,
  onDeletePrompt,
}: WorkspaceSidebarProps) {
  return (
    <aside className="rounded-[28px] border border-stone-200 bg-[#fcfbf7] shadow-[0_10px_30px_rgba(15,23,42,0.03)] lg:sticky lg:top-4">
      <div className="border-b border-stone-200 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
          Prompt Library
        </p>
        <h2 className="mt-2 font-['Space_Grotesk'] text-xl font-semibold tracking-tight text-slate-950">
          模板空间
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          官方模板只读；个人模板只属于当前员工编号 {currentEmployeeId}。
        </p>
      </div>

      <div className="border-b border-stone-200 px-4 py-3">
        <div className="grid grid-cols-2 gap-2 rounded-[18px] bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => onPanelChange('official')}
            className={`rounded-[14px] px-3 py-2 text-sm font-medium transition ${
              templatePanel === 'official'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-500'
            }`}
          >
            官方模板
          </button>
          <button
            type="button"
            onClick={() => onPanelChange('personal')}
            className={`rounded-[14px] px-3 py-2 text-sm font-medium transition ${
              templatePanel === 'personal'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-500'
            }`}
          >
            我的模板
          </button>
        </div>
      </div>

      <div className="chat-scroll space-y-4 overflow-y-auto px-4 py-4 lg:max-h-[calc(100vh-11rem)]">
        {panelError ? (
          <div className="rounded-[18px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {panelError}
          </div>
        ) : null}

        {templatePanel === 'official' ? (
          templateSections.map((section) => (
            <section key={section.category} className="space-y-3">
              <div className="px-1">
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-amber-700">
                  {section.meta.title}
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {section.meta.description}
                </p>
              </div>

              {section.templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => onApplyTemplate(template.content)}
                  className="w-full rounded-[20px] border border-stone-200 bg-white p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/30"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-700">
                      {template.category}
                    </span>
                    <span className="text-xs text-slate-400">只读模板</span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-950">
                    {template.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {template.description}
                  </p>
                  <p className="mt-3 line-clamp-8 whitespace-pre-wrap text-xs leading-6 text-slate-500">
                    {template.content}
                  </p>
                </button>
              ))}
            </section>
          ))
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onCreateCategory}
                className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-white"
              >
                新建分类
              </button>
              <button
                type="button"
                onClick={onCreatePrompt}
                disabled={personalCategories.length === 0}
                className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-white disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300"
              >
                新建提示词
              </button>
            </div>

            {groupedPersonalTemplates.length === 0 ? (
              <div className="rounded-[20px] border border-dashed border-stone-300 bg-white px-4 py-5 text-sm leading-7 text-slate-600">
                你还没有任何个人模板。先创建分类，再把主编辑区内容保存为个人提示词，或者直接新建一条。
              </div>
            ) : (
              groupedPersonalTemplates.map(({ category, prompts }) => (
                <section key={category.id} className="space-y-3 rounded-[22px] border border-stone-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950">
                        {category.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {prompts.length} 条提示词
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRenameCategory(category)}
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        重命名
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(category)}
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        删除
                      </button>
                    </div>
                  </div>

                  {prompts.length === 0 ? (
                    <div className="rounded-[18px] border border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-sm text-slate-500">
                      当前分类还没有提示词。
                    </div>
                  ) : (
                    prompts.map((prompt) => (
                      <div
                        key={prompt.id}
                        className="rounded-[18px] border border-stone-200 bg-stone-50 p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-950">
                              {prompt.title}
                            </h4>
                            <p className="mt-1 text-xs leading-6 text-slate-500">
                              {prompt.description || '无描述'}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onApplyTemplate(prompt.content)}
                              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white"
                            >
                              插入
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditPrompt(prompt)}
                              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white"
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePrompt(prompt)}
                              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                        <p className="mt-3 line-clamp-6 whitespace-pre-wrap text-xs leading-6 text-slate-500">
                          {prompt.content}
                        </p>
                      </div>
                    ))
                  )}
                </section>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
