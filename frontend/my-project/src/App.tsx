import { useEffect, useMemo, useRef, useState } from 'react'
import MessageCard from './components/MessageCard'
import TemplateEditorModal from './components/TemplateEditorModal'
import WorkspaceEntry from './components/WorkspaceEntry'
import WorkspaceSidebar from './components/WorkspaceSidebar'
import {
  promptTemplates,
  templateCategoryMeta,
  type PromptTemplateCategory,
} from './constants/promptTemplates'
import { streamChatCompletion } from './lib/chatStream'
import { copyMarkdown } from './lib/copyMarkdown'
import {
  createPersonalPrompt,
  createPromptCategory,
  deletePersonalPrompt,
  deletePromptCategory,
  getWorkspaceBootstrap,
  renamePromptCategory,
  updatePersonalPrompt,
} from './lib/workspaceApi'
import type { ChatMessage, CopyStatus } from './types/chat'
import type {
  PersonalPrompt,
  PromptCategory,
} from './types/workspace'

const EMPLOYEE_STORAGE_KEY = 'workspace-employee-id'
const DEFAULT_CHAT_MODEL = 'anthropic/claude-opus-4.6'
const CHAT_MODELS = [
  {
    value: 'anthropic/claude-opus-4.6',
    label: 'Claude Opus 4.6',
  },
  {
    value: 'google/gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview',
  },
  {
    value: 'minimax/minimax-m2.5',
    label: 'MiniMax M2.5',
  },
] as const

type CopyState = Record<string, CopyStatus>
type TemplatePanel = 'official' | 'personal'
type WorkspaceMode = 'entry' | 'workspace'

type TemplateEditorState = {
  isOpen: boolean
  mode: 'create' | 'edit'
  promptId: string | null
  title: string
  description: string
  categoryId: string
  content: string
  error: string | null
  isSaving: boolean
}

const templateSections = (
  Object.keys(templateCategoryMeta) as PromptTemplateCategory[]
).map((category) => ({
  category,
  meta: templateCategoryMeta[category],
  templates: promptTemplates.filter((template) => template.category === category),
}))

function createMessage(
  role: ChatMessage['role'],
  content: string,
  status: ChatMessage['status'] = 'done',
): ChatMessage {
  return {
    id: `${role}-${crypto.randomUUID()}`,
    role,
    content,
    status,
  }
}

function sortCategories(categories: PromptCategory[]) {
  return [...categories].sort((left, right) => left.name.localeCompare(right.name))
}

function sortPrompts(prompts: PersonalPrompt[]) {
  return [...prompts].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  )
}

function createEditorState(
  mode: 'create' | 'edit',
  categories: PromptCategory[],
  content: string,
  promptItem?: PersonalPrompt,
): TemplateEditorState {
  return {
    isOpen: true,
    mode,
    promptId: promptItem?.id ?? null,
    title: promptItem?.title ?? '',
    description: promptItem?.description ?? '',
    categoryId: promptItem?.categoryId ?? categories[0]?.id ?? '',
    content: promptItem?.content ?? content,
    error: null,
    isSaving: false,
  }
}

export default function App() {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('entry')
  const [currentEmployeeId, setCurrentEmployeeId] = useState<string | null>(null)
  const [employeeIdInput, setEmployeeIdInput] = useState('')
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(false)
  const [templatePanel, setTemplatePanel] = useState<TemplatePanel>('official')
  const [personalCategories, setPersonalCategories] = useState<PromptCategory[]>([])
  const [personalPrompts, setPersonalPrompts] = useState<PersonalPrompt[]>([])
  const [panelError, setPanelError] = useState<string | null>(null)
  const [templateEditorState, setTemplateEditorState] =
    useState<TemplateEditorState | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [selectedModel, setSelectedModel] = useState<string>(DEFAULT_CHAT_MODEL)
  const [isStreaming, setIsStreaming] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<CopyState>({})
  const abortControllerRef = useRef<AbortController | null>(null)
  const copyTimeoutRef = useRef<number | null>(null)
  const resultBottomRef = useRef<HTMLDivElement | null>(null)
  const hydratedRef = useRef(false)

  const groupedPersonalTemplates = useMemo(
    () =>
      sortCategories(personalCategories).map((category) => ({
        category,
        prompts: sortPrompts(
          personalPrompts.filter((promptItem) => promptItem.categoryId === category.id),
        ),
      })),
    [personalCategories, personalPrompts],
  )

  useEffect(() => {
    if (hydratedRef.current) {
      return
    }
    hydratedRef.current = true

    const savedEmployeeId = localStorage.getItem(EMPLOYEE_STORAGE_KEY)
    if (!savedEmployeeId) {
      return
    }

    setEmployeeIdInput(savedEmployeeId)
    void bootstrapWorkspace(savedEmployeeId, true)
  }, [])

  useEffect(() => {
    if (!messages.length) {
      return
    }
    resultBottomRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    })
  }, [messages])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  function resetConversationState() {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setMessages([])
    setPrompt('')
    setErrorMessage(null)
    setCopyState({})
    setIsStreaming(false)
  }

  function resetWorkspaceState() {
    resetConversationState()
    setPersonalCategories([])
    setPersonalPrompts([])
    setTemplatePanel('official')
    setPanelError(null)
    setTemplateEditorState(null)
    setCurrentEmployeeId(null)
  }

  async function bootstrapWorkspace(employeeId: string, silent = false) {
    if (!/^\d{3}$/.test(employeeId)) {
      setWorkspaceError('员工编号必须是 3 位数字。')
      setWorkspaceMode('entry')
      return
    }

    setIsWorkspaceLoading(true)
    setWorkspaceError(null)

    try {
      const workspace = await getWorkspaceBootstrap(employeeId)
      setCurrentEmployeeId(workspace.employeeId)
      setPersonalCategories(sortCategories(workspace.categories))
      setPersonalPrompts(sortPrompts(workspace.prompts))
      setPanelError(null)
      localStorage.setItem(EMPLOYEE_STORAGE_KEY, employeeId)
      setWorkspaceMode('workspace')
      setEmployeeIdInput(employeeId)
    } catch (error) {
      localStorage.removeItem(EMPLOYEE_STORAGE_KEY)
      resetWorkspaceState()
      setWorkspaceMode('entry')
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : silent
            ? '员工编号不可用，请重新输入。'
            : '无法进入工作台。',
      )
    } finally {
      setIsWorkspaceLoading(false)
    }
  }

  function leaveWorkspace() {
    localStorage.removeItem(EMPLOYEE_STORAGE_KEY)
    resetWorkspaceState()
    setWorkspaceMode('entry')
    setEmployeeIdInput('')
    setWorkspaceError(null)
  }

  function scheduleCopyReset(messageId: string) {
    if (copyTimeoutRef.current) {
      window.clearTimeout(copyTimeoutRef.current)
    }

    copyTimeoutRef.current = window.setTimeout(() => {
      setCopyState((current) => ({
        ...current,
        [messageId]: 'idle',
      }))
    }, 1600)
  }

  async function handleCopy(message: ChatMessage) {
    try {
      await copyMarkdown(message.content)
      setCopyState((current) => ({
        ...current,
        [message.id]: 'success',
      }))
    } catch {
      setCopyState((current) => ({
        ...current,
        [message.id]: 'error',
      }))
    } finally {
      scheduleCopyReset(message.id)
    }
  }

  async function handleSubmit(nextPrompt?: string) {
    const content = (nextPrompt ?? prompt).trim()
    if (!content || isStreaming) {
      return
    }

    setErrorMessage(null)
    setPrompt('')

    const userMessage = createMessage('user', content)
    const assistantMessage = createMessage('assistant', '', 'streaming')
    const assistantId = assistantMessage.id

    setMessages((current) => [...current, userMessage, assistantMessage])

    const controller = new AbortController()
    abortControllerRef.current = controller
    setIsStreaming(true)

    let receivedContent = false

    try {
      await streamChatCompletion({
        prompt: content,
        model: selectedModel,
        signal: controller.signal,
        onToken: (delta) => {
          receivedContent = true
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? { ...message, content: message.content + delta }
                : message,
            ),
          )
        },
        onDone: () => {
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId ? { ...message, status: 'done' } : message,
            ),
          )
        },
        onError: (message) => {
          setMessages((current) => {
            const next: ChatMessage[] = current.map((entry) => {
              if (entry.id !== assistantId) {
                return entry
              }

              return {
                ...entry,
                status: receivedContent ? 'done' : 'error',
                content: receivedContent ? entry.content : '',
              }
            })

            if (!receivedContent) {
              return next.map((entry) =>
                entry.id === assistantId ? { ...entry, content: message } : entry,
              )
            }

            return [...next, createMessage('assistant', message, 'error')]
          })
          setErrorMessage(message)
        },
      })
    } finally {
      abortControllerRef.current = null
      setIsStreaming(false)
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort()
  }

  function handleClearHistory() {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsStreaming(false)
    setMessages([])
    setErrorMessage(null)
    setCopyState({})
  }

  function handleTemplateApply(templateContent: string) {
    if (prompt.trim()) {
      const shouldReplace = window.confirm('当前输入框已有内容，确认清空并填入这个模板吗？')
      if (!shouldReplace) {
        return
      }
    }

    setPrompt(templateContent)
    setErrorMessage(null)
  }

  async function handleCreateCategory() {
    if (!currentEmployeeId) {
      return
    }
    const nextCategoryName = window.prompt('输入新分类名称')
    if (!nextCategoryName?.trim()) {
      return
    }
    try {
      const category = await createPromptCategory(currentEmployeeId, {
        name: nextCategoryName,
      })
      setPersonalCategories((current) => sortCategories([...current, category]))
      setTemplatePanel('personal')
      setPanelError(null)
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : '创建分类失败。')
    }
  }

  async function handleRenameCategory(category: PromptCategory) {
    if (!currentEmployeeId) {
      return
    }
    const nextCategoryName = window.prompt('修改分类名称', category.name)
    if (!nextCategoryName?.trim() || nextCategoryName.trim() === category.name) {
      return
    }
    try {
      const updatedCategory = await renamePromptCategory(currentEmployeeId, category.id, {
        name: nextCategoryName,
      })
      setPersonalCategories((current) =>
        sortCategories(
          current.map((item) => (item.id === updatedCategory.id ? updatedCategory : item)),
        ),
      )
      setPanelError(null)
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : '重命名分类失败。')
    }
  }

  async function handleDeleteCategory(category: PromptCategory) {
    if (!currentEmployeeId) {
      return
    }
    if (!window.confirm(`确认删除分类 ${category.name} 吗？`)) {
      return
    }
    try {
      await deletePromptCategory(currentEmployeeId, category.id)
      setPersonalCategories((current) => current.filter((item) => item.id !== category.id))
      setPersonalPrompts((current) => current.filter((item) => item.categoryId !== category.id))
      setPanelError(null)
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : '删除分类失败。')
    }
  }

  function openPromptCreateDialog(fromEditor = false) {
    if (!personalCategories.length) {
      setTemplatePanel('personal')
      setPanelError('请先在“我的模板”中创建一个分类。')
      return
    }
    setTemplateEditorState(
      createEditorState('create', personalCategories, fromEditor ? prompt : ''),
    )
    setPanelError(null)
    setTemplatePanel('personal')
  }

  function openPromptEditDialog(promptItem: PersonalPrompt) {
    setTemplateEditorState(
      createEditorState('edit', personalCategories, promptItem.content, promptItem),
    )
    setTemplatePanel('personal')
  }

  async function submitTemplateEditor() {
    if (!templateEditorState || !currentEmployeeId) {
      return
    }
    if (
      !templateEditorState.title.trim() ||
      !templateEditorState.content.trim() ||
      !templateEditorState.categoryId
    ) {
      setTemplateEditorState((current) =>
        current ? { ...current, error: '标题、分类和内容不能为空。' } : current,
      )
      return
    }

    setTemplateEditorState((current) =>
      current ? { ...current, isSaving: true, error: null } : current,
    )

    try {
      if (templateEditorState.mode === 'create') {
        const createdPrompt = await createPersonalPrompt(currentEmployeeId, {
          categoryId: templateEditorState.categoryId,
          title: templateEditorState.title,
          description: templateEditorState.description,
          content: templateEditorState.content,
        })
        setPersonalPrompts((current) => sortPrompts([createdPrompt, ...current]))
      } else {
        const updatedPrompt = await updatePersonalPrompt(
          currentEmployeeId,
          templateEditorState.promptId ?? '',
          {
            categoryId: templateEditorState.categoryId,
            title: templateEditorState.title,
            description: templateEditorState.description,
            content: templateEditorState.content,
          },
        )
        setPersonalPrompts((current) =>
          sortPrompts(
            current.map((item) => (item.id === updatedPrompt.id ? updatedPrompt : item)),
          ),
        )
      }
      setPanelError(null)
      setTemplateEditorState(null)
    } catch (error) {
      setTemplateEditorState((current) =>
        current
          ? {
              ...current,
              isSaving: false,
              error: error instanceof Error ? error.message : '保存个人提示词失败。',
            }
          : current,
      )
    }
  }

  async function handleDeletePrompt(promptItem: PersonalPrompt) {
    if (!currentEmployeeId) {
      return
    }
    if (!window.confirm(`确认删除提示词 ${promptItem.title} 吗？`)) {
      return
    }
    try {
      await deletePersonalPrompt(currentEmployeeId, promptItem.id)
      setPersonalPrompts((current) => current.filter((item) => item.id !== promptItem.id))
      setPanelError(null)
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : '删除提示词失败。')
    }
  }

  if (workspaceMode === 'entry') {
    return (
      <WorkspaceEntry
        employeeIdInput={employeeIdInput}
        isLoading={isWorkspaceLoading}
        error={workspaceError}
        onEmployeeIdChange={setEmployeeIdInput}
        onSubmit={() => {
          void bootstrapWorkspace(employeeIdInput)
        }}
      />
    )
  }

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f7f5ef_0%,#f1ede3_100%)] text-slate-900">
      <div className="mx-auto max-w-[1560px] px-4 py-4 sm:px-6 lg:px-8">
        <header className="mb-4 flex flex-col gap-4 rounded-[24px] border border-stone-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
              Reddit Content Ops
            </p>
            <h1 className="mt-2 font-['Space_Grotesk'] text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              内部文案优化工作台
            </h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              先编辑提示词，再提交优化。当前员工空间会独立保存个人分类和个人提示词。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-full border border-slate-200 bg-stone-100 px-4 py-2 text-sm font-medium text-slate-700">
              员工 {currentEmployeeId}
            </div>
            <label className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
              <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Model
              </span>
              <select
                aria-label="选择模型"
                value={selectedModel}
                onChange={(event) => setSelectedModel(event.target.value)}
                disabled={isStreaming}
                className="rounded-full bg-transparent pr-6 text-sm font-medium text-slate-800 outline-none disabled:text-slate-400"
              >
                {CHAT_MODELS.map((modelOption) => (
                  <option key={modelOption.value} value={modelOption.value}>
                    {modelOption.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={handleClearHistory}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              清空历史
            </button>
            <button
              type="button"
              onClick={leaveWorkspace}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              切换编号
            </button>
          </div>
        </header>

        <main className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_390px]">
          <section className="space-y-4">
            <div className="rounded-[28px] border border-stone-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
              <div className="border-b border-stone-200 px-5 py-4 sm:px-6">
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-amber-700">
                  Prompt Editor
                </p>
                <h2 className="mt-2 font-['Space_Grotesk'] text-xl font-semibold tracking-tight text-slate-950">
                  主编辑区
                </h2>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void handleSubmit()
                }}
                className="space-y-4 px-4 py-4 sm:px-6"
              >
                <label className="sr-only" htmlFor="chat-prompt">
                  输入问题
                </label>
                <textarea
                  id="chat-prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={12}
                  placeholder="先从右侧插入模板，或直接在这里粘贴需要优化的 Reddit 文案。"
                  className="min-h-[18rem] w-full resize-y rounded-[22px] border border-stone-200 bg-stone-50 px-5 py-4 text-[15px] leading-7 text-slate-900 outline-none placeholder:text-slate-400 focus:border-amber-300 focus:bg-white"
                />

                <div className="flex flex-col gap-3 border-t border-stone-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-2xl text-sm text-slate-500">
                    {errorMessage ??
                      `每次只发送当前编辑器内容，不带历史上下文。当前模型：${selectedModel}。回复可一键复制原始 Markdown。`}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openPromptCreateDialog(true)}
                      disabled={!prompt.trim() || personalCategories.length === 0}
                      className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300"
                    >
                      保存为个人提示词
                    </button>
                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={handleStop}
                        className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
                      >
                        停止生成
                      </button>
                    ) : null}
                    <button
                      type="submit"
                      disabled={isStreaming || !prompt.trim()}
                      className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      {isStreaming ? '生成中...' : '提交优化'}
                    </button>
                  </div>
                </div>
              </form>
            </div>

            <section className="rounded-[28px] border border-stone-200 bg-white">
              <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4 sm:px-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.26em] text-amber-700">
                    Output
                  </p>
                  <h2 className="mt-2 font-['Space_Grotesk'] text-xl font-semibold tracking-tight text-slate-950">
                    生成结果
                  </h2>
                </div>
              </div>

              <div className="space-y-5 px-4 py-4 sm:px-6">
                {messages.length === 0 ? (
                  <div className="rounded-[22px] border border-dashed border-stone-300 bg-stone-50 px-5 py-6 text-sm leading-7 text-slate-600">
                    编辑器现在固定在上方。先从右侧选择官方模板或个人模板，再点击提交优化。生成结果会显示在这里。
                  </div>
                ) : (
                  messages.map((message) => (
                    <MessageCard
                      key={message.id}
                      message={message}
                      copyStatus={copyState[message.id] ?? 'idle'}
                      onCopy={handleCopy}
                    />
                  ))
                )}
                <div ref={resultBottomRef} />
              </div>
            </section>
          </section>

          <WorkspaceSidebar
            currentEmployeeId={currentEmployeeId ?? ''}
            templatePanel={templatePanel}
            panelError={panelError}
            templateSections={templateSections}
            groupedPersonalTemplates={groupedPersonalTemplates}
            personalCategories={personalCategories}
            onPanelChange={setTemplatePanel}
            onApplyTemplate={handleTemplateApply}
            onCreateCategory={() => {
              void handleCreateCategory()
            }}
            onCreatePrompt={() => openPromptCreateDialog(false)}
            onRenameCategory={(category) => {
              void handleRenameCategory(category)
            }}
            onDeleteCategory={(category) => {
              void handleDeleteCategory(category)
            }}
            onEditPrompt={openPromptEditDialog}
            onDeletePrompt={(promptItem) => {
              void handleDeletePrompt(promptItem)
            }}
          />
        </main>
      </div>

      {templateEditorState?.isOpen ? (
        <TemplateEditorModal
          isSaving={templateEditorState.isSaving}
          mode={templateEditorState.mode}
          title={templateEditorState.title}
          description={templateEditorState.description}
          categoryId={templateEditorState.categoryId}
          content={templateEditorState.content}
          error={templateEditorState.error}
          categories={personalCategories}
          onClose={() => setTemplateEditorState(null)}
          onSubmit={() => {
            void submitTemplateEditor()
          }}
          onFieldChange={(field, value) =>
            setTemplateEditorState((current) =>
              current ? { ...current, [field]: value } : current,
            )
          }
        />
      ) : null}
    </div>
  )
}
