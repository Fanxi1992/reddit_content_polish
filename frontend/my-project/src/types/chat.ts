export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  status: 'done' | 'streaming' | 'error'
}

export type CopyStatus = 'idle' | 'success' | 'error'
