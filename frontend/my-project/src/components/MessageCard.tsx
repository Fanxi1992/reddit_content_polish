import MarkdownMessage from './MarkdownMessage'
import type { ChatMessage, CopyStatus } from '../types/chat'

type MessageCardProps = {
  message: ChatMessage
  copyStatus: CopyStatus
  onCopy: (message: ChatMessage) => void
}

function copyLabel(status: CopyStatus) {
  if (status === 'success') {
    return '已复制'
  }
  if (status === 'error') {
    return '复制失败'
  }
  return '复制 Markdown'
}

export default function MessageCard({
  message,
  copyStatus,
  onCopy,
}: MessageCardProps) {
  const isUser = message.role === 'user'
  const isError = message.status === 'error'
  const canCopy = !isUser && !!message.content.trim() && message.status !== 'streaming'

  return (
    <article
      className={`rounded-[24px] border px-4 py-4 sm:px-5 ${
        isUser
          ? 'ml-auto max-w-3xl border-slate-900 bg-slate-950 text-white'
          : isError
            ? 'max-w-4xl border-rose-200 bg-rose-50 text-rose-950'
            : 'max-w-4xl border-slate-200 bg-white'
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-2xl text-xs font-semibold uppercase tracking-[0.2em] ${
              isUser
                ? 'bg-white/12 text-white'
                : isError
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-50 text-amber-700'
            }`}
          >
            {isUser ? 'You' : 'AI'}
          </div>
          <div>
            <p className="text-sm font-semibold">
              {isUser ? '当前输入' : '优化结果'}
            </p>
            <p
              className={`text-xs ${
                isUser
                  ? 'text-slate-300'
                  : isError
                    ? 'text-rose-700'
                    : 'text-slate-500'
              }`}
            >
              {isUser
                ? '仅本轮发送给模型'
                : message.status === 'streaming'
                  ? '生成中'
                  : isError
                    ? 'Error'
                    : 'Markdown Ready'}
            </p>
          </div>
        </div>

        {!isUser ? (
          <button
            type="button"
            onClick={() => onCopy(message)}
            disabled={!canCopy}
            className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300"
          >
            {message.status === 'streaming' ? '生成中' : copyLabel(copyStatus)}
          </button>
        ) : null}
      </div>

      {isUser ? (
        <p className="whitespace-pre-wrap text-[15px] leading-7 text-white/92">
          {message.content}
        </p>
      ) : (
        <div className="relative">
          <MarkdownMessage content={message.content} />
          {message.status === 'streaming' ? (
            <span className="inline-flex h-5 w-2 translate-y-1 animate-pulse rounded-full bg-amber-500/80 align-middle" />
          ) : null}
        </div>
      )}
    </article>
  )
}
