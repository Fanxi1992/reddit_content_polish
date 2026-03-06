import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'
import { promptTemplates } from './constants/promptTemplates'

function createStreamResponse(chunks: string[]) {
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)))
        controller.close()
      },
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
      },
    },
  )
}

describe('App', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('applies a template into the input without auto sending', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /Reddit Post 选题策划/i }))

    expect(screen.getByLabelText('输入问题')).toHaveValue(
      promptTemplates[0].content,
    )
    expect(screen.queryByText('当前输入')).not.toBeInTheDocument()
  })

  it('confirms before replacing existing prompt with a template', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '已有内容' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Subreddit 适配改写/i }))

    expect(window.confirm).toHaveBeenCalled()
    expect(screen.getByLabelText('输入问题')).toHaveValue(
      promptTemplates[1].content,
    )
  })

  it('sends only the current prompt and renders streamed markdown', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        createStreamResponse([
          'event: token\ndata: {"delta":"| A | B |\\n| --- | --- |\\n"}\n\n',
          'event: token\ndata: {"delta":"| 1 | 2 |"}\n\n',
          'event: done\ndata: {"model":"anthropic/claude-opus-4.6","finish_reason":"stop"}\n\n',
        ]),
      )

    render(<App />)

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '只发这一句' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交优化' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/chat/stream',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ prompt: '只发这一句' }),
        }),
      )
    })

    expect(await screen.findByText('只发这一句')).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('copies assistant markdown from raw message content', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createStreamResponse([
        'event: token\ndata: {"delta":"## Title\\n\\n- item"}\n\n',
        'event: done\ndata: {"model":"anthropic/claude-opus-4.6","finish_reason":"stop"}\n\n',
      ]),
    )

    render(<App />)

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '测试复制' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交优化' }))

    const copyButton = await screen.findByRole('button', { name: '复制 Markdown' })
    fireEvent.click(copyButton)

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('## Title\n\n- item')
    })
  })

  it('clears history and resets the workspace', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createStreamResponse([
        'event: token\ndata: {"delta":"结果"}\n\n',
        'event: done\ndata: {"model":"anthropic/claude-opus-4.6","finish_reason":"stop"}\n\n',
      ]),
    )

    render(<App />)

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '先生成一条' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交优化' }))

    expect(await screen.findByText('结果')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '清空历史' }))

    expect(screen.queryByText('结果')).not.toBeInTheDocument()
    expect(screen.getByText(/从右侧选择一个内部模板/)).toBeInTheDocument()
  })
})
