import { useEffect, useRef, useState } from 'react'
import MarkdownMessage from './components/MarkdownMessage'
import { streamChatCompletion } from './lib/chatStream'
import type { ChatMessage } from './types/chat'

const examplePrompts = [
  '给我写一版更专业的产品发布公告，语气克制但有说服力。',
  '把这段中文文案改成更适合官网 Hero 区域的短句。',
  '比较一下自建 Agent 与工作流编排平台的优缺点，用表格输出。',
]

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

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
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
    }
  }, [])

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

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,rgba(13,148,136,0.14),transparent_32%),linear-gradient(180deg,#f8fbfb_0%,#eef4f3_48%,#e6eeee_100%)] text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 rounded-[28px] border border-white/70 bg-white/75 px-5 py-5 shadow-[0_18px_70px_rgba(15,23,42,0.08)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-teal-700">
              OpenRouter Chatbot
            </p>
            <div>
              <h1 className="font-['Space_Grotesk'] text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                标准 AI 对话界面
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                单轮输入，流式输出。思考模式开启但不显示，只保留最终 Markdown
                回答。
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 self-start rounded-full border border-slate-200 bg-slate-950 px-4 py-2 text-sm font-medium text-slate-50 shadow-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_16px_rgba(74,222,128,0.75)]" />
            anthropic/claude-opus-4.6
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col rounded-[32px] border border-white/70 bg-white/78 shadow-[0_30px_100px_rgba(15,23,42,0.1)] backdrop-blur-xl">
          <section
            ref={listRef}
            className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-7 sm:py-7"
          >
            {messages.length === 0 ? (
              <div className="grid gap-6 py-8 lg:grid-cols-[1.2fr_0.8fr]">
                <div className="rounded-[28px] border border-slate-200/70 bg-[linear-gradient(135deg,rgba(15,23,42,0.98),rgba(15,118,110,0.92))] p-6 text-white shadow-[0_20px_80px_rgba(15,23,42,0.18)] sm:p-8">
                  <p className="text-xs font-semibold uppercase tracking-[0.32em] text-teal-200/80">
                    Ready to ship
                  </p>
                  <h2 className="mt-3 font-['Space_Grotesk'] text-3xl font-semibold tracking-tight sm:text-4xl">
                    更像生产环境，而不是演示页面。
                  </h2>
                  <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-200 sm:text-base">
                    支持 Markdown、代码块、表格和流式输出。每次提问都从零开始发送给模型，但页面会保留之前的问答结果，方便横向比较。
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="px-1 text-xs font-semibold uppercase tracking-[0.3em] text-slate-500">
                    Try one
                  </p>
                  {examplePrompts.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        void handleSubmit(example)
                      }}
                      className="group w-full rounded-[24px] border border-slate-200 bg-white/90 p-4 text-left transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-[0_14px_40px_rgba(15,118,110,0.12)]"
                    >
                      <div className="mb-2 text-xs font-semibold uppercase tracking-[0.26em] text-teal-700">
                        示例提示词
                      </div>
                      <div className="text-sm leading-6 text-slate-700 transition group-hover:text-slate-950">
                        {example}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <article
                  key={message.id}
                  className={`max-w-4xl rounded-[28px] border px-4 py-4 shadow-sm sm:px-5 ${
                    message.role === 'user'
                      ? 'ml-auto border-slate-900 bg-slate-950 text-white'
                      : message.status === 'error'
                        ? 'border-rose-200 bg-rose-50 text-rose-950'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-2xl text-xs font-semibold uppercase tracking-[0.2em] ${
                          message.role === 'user'
                            ? 'bg-white/12 text-white'
                            : message.status === 'error'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-teal-50 text-teal-700'
                        }`}
                      >
                        {message.role === 'user' ? 'You' : 'AI'}
                      </div>
                      <div>
                        <p className="text-sm font-semibold">
                          {message.role === 'user' ? '当前输入' : '模型回复'}
                        </p>
                        <p
                          className={`text-xs ${
                            message.role === 'user'
                              ? 'text-slate-300'
                              : message.status === 'error'
                                ? 'text-rose-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {message.role === 'user'
                            ? '仅本轮发送给模型'
                            : message.status === 'streaming'
                              ? 'Streaming'
                              : message.status === 'error'
                                ? 'Error'
                                : 'Complete'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {message.role === 'user' ? (
                    <p className="whitespace-pre-wrap text-[15px] leading-7 text-white/92">
                      {message.content}
                    </p>
                  ) : (
                    <div className="relative">
                      <MarkdownMessage content={message.content} />
                      {message.status === 'streaming' ? (
                        <span className="inline-flex h-5 w-2 translate-y-1 animate-pulse rounded-full bg-teal-500/80 align-middle" />
                      ) : null}
                    </div>
                  )}
                </article>
              ))
            )}
          </section>

          <footer className="border-t border-slate-200/80 px-4 py-4 sm:px-7 sm:py-5">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void handleSubmit()
              }}
              className="rounded-[28px] border border-slate-200 bg-slate-50/80 p-3 shadow-inner"
            >
              <label className="sr-only" htmlFor="chat-prompt">
                输入问题
              </label>
              <textarea
                id="chat-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={4}
                placeholder="输入你的问题。每次只发送当前内容，不带历史上下文。"
                className="min-h-28 w-full resize-none rounded-[22px] border border-transparent bg-white px-4 py-3 text-[15px] leading-7 text-slate-900 outline-none ring-0 placeholder:text-slate-400 focus:border-teal-200"
                disabled={isStreaming}
              />
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-slate-500">
                  {errorMessage ?? '支持 Markdown 输出，思考过程不展示。'}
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
                    {isStreaming ? '生成中...' : '发送问题'}
                  </button>
                </div>
              </div>
            </form>
          </footer>
        </main>
      </div>
    </div>
  )
}
