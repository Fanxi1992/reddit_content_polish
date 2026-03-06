type StreamOptions = {
  prompt: string
  model: string
  signal: AbortSignal
  onToken: (delta: string) => void
  onDone: () => void
  onError: (message: string) => void
}

type SseEvent = {
  event: string
  data: string
}

function parseEventBlock(block: string): SseEvent | null {
  const lines = block
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)

  if (lines.length === 0) {
    return null
  }

  const event = lines
    .filter((line) => line.startsWith('event:'))
    .map((line) => line.replace(/^event:\s*/, ''))[0]

  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.replace(/^data:\s*/, ''))
    .join('\n')

  if (!event || !data) {
    return null
  }

  return { event, data }
}

export async function streamChatCompletion({
  prompt,
  model,
  signal,
  onToken,
  onDone,
  onError,
}: StreamOptions) {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt, model }),
    signal,
  })

  if (!response.ok || !response.body) {
    let message = 'The chat request failed.'
    try {
      const payload = await response.json()
      message = payload.detail ?? message
    } catch {
      message = response.statusText || message
    }
    onError(message)
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }

      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''

      for (const part of parts) {
        const parsed = parseEventBlock(part)
        if (!parsed) {
          continue
        }

        const payload = JSON.parse(parsed.data) as {
          delta?: string
          message?: string
        }

        if (parsed.event === 'token' && payload.delta) {
          onToken(payload.delta)
        }

        if (parsed.event === 'done') {
          onDone()
          return
        }

        if (parsed.event === 'error') {
          onError(payload.message ?? 'The model stream failed.')
          return
        }
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      onDone()
      return
    }
    onError('The model stream failed.')
  } finally {
    reader.releaseLock()
  }
}
