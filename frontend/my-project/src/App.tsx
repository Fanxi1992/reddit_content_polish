import { useEffect, useRef, useState } from 'react'
import MessageCard from './components/MessageCard'
import { promptTemplates } from './constants/promptTemplates'
import { streamChatCompletion } from './lib/chatStream'
import { copyMarkdown } from './lib/copyMarkdown'
import type { ChatMessage, CopyStatus } from './types/chat'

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

type CopyState = Record<string, CopyStatus>

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<CopyState>({})
  const abortControllerRef = useRef<AbortController | null>(null)
  const copyTimeoutRef = useRef<number | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const container = listRef.current
    if (!container) {
      return
    }
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
      return
    }
    container.scrollTop = container.scrollHeight
  }, [messages])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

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
        signal: controller.signal,
        onToken: (delta) => {
          receivedContent = true
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? {
                    ...message,
                    content: message.content + delta,
                  }
                : message,
            ),
          )
        },
        onDone: () => {
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? {
                    ...message,
                    status: 'done',
                  }
                : message,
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
              return next.map((entry) => {
                if (entry.id !== assistantId) {
                  return entry
                }

                return {
                  ...entry,
                  content: message,
                }
              })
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

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f7f5ef_0%,#f1ede3_100%)] text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-[1480px] flex-col px-4 py-4 sm:px-6 lg:px-8">
        <header className="mb-4 flex flex-col gap-4 rounded-[24px] border border-stone-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
              Reddit Content Ops
            </p>
            <h1 className="mt-2 font-['Space_Grotesk'] text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              内部文案优化工作台
            </h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              单轮调用，不带历史记忆。适合 post、comments 和软性推广文案打磨。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-full border border-slate-200 bg-slate-950 px-4 py-2 text-sm font-medium text-white">
              anthropic/claude-opus-4.6
            </div>
            <button
              type="button"
              onClick={handleClearHistory}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              清空历史
            </button>
          </div>
        </header>

        <main className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_360px]">
          <section className="flex min-h-0 flex-col rounded-[28px] border border-stone-200 bg-white">
            <div
              ref={listRef}
              className="chat-scroll flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6"
            >
              {messages.length === 0 ? (
                <div className="rounded-[22px] border border-dashed border-stone-300 bg-stone-50 px-5 py-6 text-sm leading-7 text-slate-600">
                  从右侧选择一个内部模板，填入产品信息、目标用户、subreddit 和限制条件后，再点击发送。生成结果支持一键复制 Markdown。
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
            </div>

            <footer className="border-t border-stone-200 px-4 py-4 sm:px-6">
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void handleSubmit()
                }}
                className="rounded-[24px] border border-stone-200 bg-stone-50 p-3"
              >
                <label className="sr-only" htmlFor="chat-prompt">
                  输入问题
                </label>
                <textarea
                  id="chat-prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={7}
                  placeholder="粘贴你的 Reddit 文案需求或从右侧插入模板后再编辑。"
                  className="min-h-40 w-full resize-none rounded-[18px] border border-transparent bg-white px-4 py-3 text-[15px] leading-7 text-slate-900 outline-none placeholder:text-slate-400 focus:border-amber-200"
                />
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm text-slate-500">
                    {errorMessage ??
                      '复制按钮会保留原始 Markdown，适合粘贴到飞书文档继续编辑。'}
                  </div>
                  <div className="flex items-center gap-3">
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
            </footer>
          </section>

          <aside className="flex min-h-0 flex-col rounded-[28px] border border-stone-200 bg-[#fcfbf7]">
            <div className="border-b border-stone-200 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
                Prompt Library
              </p>
              <h2 className="mt-2 font-['Space_Grotesk'] text-xl font-semibold tracking-tight text-slate-950">
                Reddit 内部模板
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                点击后只填入输入框，不会自动发送。带占位符的部分需要员工自行修改。
              </p>
            </div>

            <div className="chat-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {promptTemplates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => handleTemplateApply(template.content)}
                  className="w-full rounded-[20px] border border-stone-200 bg-white p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-700">
                      {template.category}
                    </span>
                    <span className="text-xs text-slate-400">插入模板</span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-950">
                    {template.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {template.description}
                  </p>
                  <p className="mt-3 line-clamp-5 whitespace-pre-wrap text-xs leading-6 text-slate-500">
                    {template.content}
                  </p>
                </button>
              ))}
            </div>
          </aside>
        </main>
      </div>
    </div>
  )
}
