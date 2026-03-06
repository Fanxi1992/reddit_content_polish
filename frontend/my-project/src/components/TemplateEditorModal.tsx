import type { PromptCategory } from '../types/workspace'

type TemplateEditorModalProps = {
  isSaving: boolean
  mode: 'create' | 'edit'
  title: string
  description: string
  categoryId: string
  content: string
  error: string | null
  categories: PromptCategory[]
  onClose: () => void
  onSubmit: () => void
  onFieldChange: (
    field: 'title' | 'description' | 'categoryId' | 'content',
    value: string,
  ) => void
}

export default function TemplateEditorModal({
  isSaving,
  mode,
  title,
  description,
  categoryId,
  content,
  error,
  categories,
  onClose,
  onSubmit,
  onFieldChange,
}: TemplateEditorModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
      <div className="w-full max-w-3xl rounded-[28px] border border-stone-200 bg-white shadow-[0_28px_90px_rgba(15,23,42,0.18)]">
        <div className="border-b border-stone-200 px-5 py-4 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
            Personal Prompt
          </p>
          <h3 className="mt-2 font-['Space_Grotesk'] text-xl font-semibold tracking-tight text-slate-950">
            {mode === 'create' ? '保存个人提示词' : '编辑个人提示词'}
          </h3>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm text-slate-700">
              <span className="mb-2 block font-medium">标题</span>
              <input
                value={title}
                onChange={(event) => onFieldChange('title', event.target.value)}
                className="w-full rounded-[16px] border border-stone-200 bg-stone-50 px-4 py-3 outline-none focus:border-amber-300 focus:bg-white"
              />
            </label>

            <label className="block text-sm text-slate-700">
              <span className="mb-2 block font-medium">分类</span>
              <select
                value={categoryId}
                onChange={(event) => onFieldChange('categoryId', event.target.value)}
                className="w-full rounded-[16px] border border-stone-200 bg-stone-50 px-4 py-3 outline-none focus:border-amber-300 focus:bg-white"
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-sm text-slate-700">
            <span className="mb-2 block font-medium">描述</span>
            <textarea
              rows={3}
              value={description}
              onChange={(event) => onFieldChange('description', event.target.value)}
              className="w-full rounded-[16px] border border-stone-200 bg-stone-50 px-4 py-3 outline-none focus:border-amber-300 focus:bg-white"
            />
          </label>

          <label className="block text-sm text-slate-700">
            <span className="mb-2 block font-medium">内容</span>
            <textarea
              rows={12}
              value={content}
              onChange={(event) => onFieldChange('content', event.target.value)}
              className="w-full rounded-[16px] border border-stone-200 bg-stone-50 px-4 py-3 outline-none focus:border-amber-300 focus:bg-white"
            />
          </label>

          {error ? (
            <div className="rounded-[16px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 border-t border-stone-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSaving}
            className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isSaving ? '保存中...' : '保存提示词'}
          </button>
        </div>
      </div>
    </div>
  )
}

