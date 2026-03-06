import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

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
  afterEach(() => {
    vi.restoreAllMocks()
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
    fireEvent.click(screen.getByRole('button', { name: '发送问题' }))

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

  it('shows an error bubble when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'boom' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(<App />)

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '测试错误' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送问题' }))

    expect(await screen.findByText('Error')).toBeInTheDocument()
    expect(screen.getAllByText('boom')).toHaveLength(2)
  })
})
