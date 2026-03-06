import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  })
}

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

function buildWorkspaceResponse(
  employeeId: string,
  overrides?: {
    categories?: Array<{
      id: string
      name: string
      createdAt?: string
      updatedAt?: string
    }>
    prompts?: Array<{
      id: string
      categoryId: string
      title: string
      description: string
      content: string
      createdAt?: string
      updatedAt?: string
    }>
  },
) {
  return {
    employeeId,
    categories: overrides?.categories ?? [],
    prompts: overrides?.prompts ?? [],
  }
}

async function enterWorkspace(employeeId = '001') {
  fireEvent.change(screen.getByLabelText('员工编号'), {
    target: { value: employeeId },
  })
  fireEvent.click(screen.getByRole('button', { name: '进入工作台' }))
  await screen.findByRole('heading', { name: '内部文案优化工作台' })
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(window, 'prompt').mockReturnValue('')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts at the employee entry screen and enters a valid workspace', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createJsonResponse(buildWorkspaceResponse('001')),
    )

    render(<App />)

    expect(
      screen.getByRole('heading', { name: '输入员工编号进入工作台' }),
    ).toBeInTheDocument()

    await enterWorkspace('001')

    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/001', undefined)
    expect(screen.getByText('员工 001')).toBeInTheDocument()
    expect(screen.getByLabelText('选择模型')).toHaveValue('anthropic/claude-opus-4.6')
    expect(localStorage.getItem('workspace-employee-id')).toBe('001')
  })

  it('restores the saved employee workspace on refresh', async () => {
    localStorage.setItem('workspace-employee-id', '002')

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createJsonResponse(buildWorkspaceResponse('002')),
    )

    render(<App />)

    await screen.findByText('员工 002')

    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/002', undefined)
  })

  it('creates a personal category and saves the current editor content as a personal prompt', async () => {
    vi.spyOn(window, 'prompt').mockReturnValueOnce('常用模板')

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (input === '/api/workspaces/001' && !init) {
        return Promise.resolve(createJsonResponse(buildWorkspaceResponse('001')))
      }

      if (input === '/api/workspaces/001/categories' && init?.method === 'POST') {
        return Promise.resolve(
          createJsonResponse({
            id: 'cat-1',
            name: '常用模板',
            createdAt: '2026-03-06T00:00:00Z',
            updatedAt: '2026-03-06T00:00:00Z',
          }),
        )
      }

      if (input === '/api/workspaces/001/prompts' && init?.method === 'POST') {
        return Promise.resolve(
          createJsonResponse({
            id: 'prompt-1',
            categoryId: 'cat-1',
            title: '我的私有模板',
            description: '内部常用',
            content: '这是一条个人提示词',
            createdAt: '2026-03-06T00:00:00Z',
            updatedAt: '2026-03-06T00:00:00Z',
          }),
        )
      }

      throw new Error(`Unexpected fetch: ${String(input)}`)
    })

    render(<App />)
    await enterWorkspace('001')

    fireEvent.click(screen.getByRole('button', { name: '我的模板' }))
    fireEvent.click(screen.getByRole('button', { name: '新建分类' }))

    await screen.findByText('常用模板')

    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '这是一条个人提示词' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存为个人提示词' }))

    fireEvent.change(screen.getByRole('textbox', { name: '标题' }), {
      target: { value: '我的私有模板' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: '描述' }), {
      target: { value: '内部常用' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存提示词' }))

    expect(await screen.findByText('我的私有模板')).toBeInTheDocument()

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/workspaces/001/prompts',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            category_id: 'cat-1',
            title: '我的私有模板',
            description: '内部常用',
            content: '这是一条个人提示词',
          }),
        }),
      )
    })
  })

  it('switches employee ids and keeps personal templates isolated', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (input === '/api/workspaces/001' && !init) {
        return Promise.resolve(
          createJsonResponse(
            buildWorkspaceResponse('001', {
              categories: [
                {
                  id: 'cat-1',
                  name: '我的分类',
                  createdAt: '2026-03-06T00:00:00Z',
                  updatedAt: '2026-03-06T00:00:00Z',
                },
              ],
              prompts: [
                {
                  id: 'prompt-1',
                  categoryId: 'cat-1',
                  title: '员工001模板',
                  description: 'desc',
                  content: 'content',
                  createdAt: '2026-03-06T00:00:00Z',
                  updatedAt: '2026-03-06T00:00:00Z',
                },
              ],
            }),
          ),
        )
      }

      if (input === '/api/workspaces/002' && !init) {
        return Promise.resolve(createJsonResponse(buildWorkspaceResponse('002')))
      }

      throw new Error(`Unexpected fetch: ${String(input)}`)
    })

    render(<App />)
    await enterWorkspace('001')

    fireEvent.click(screen.getByRole('button', { name: '我的模板' }))
    expect(await screen.findByText('员工001模板')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '切换编号' }))
    expect(
      await screen.findByRole('heading', { name: '输入员工编号进入工作台' }),
    ).toBeInTheDocument()

    await enterWorkspace('002')
    fireEvent.click(screen.getByRole('button', { name: '我的模板' }))

    expect(screen.getByText('员工 002')).toBeInTheDocument()
    expect(screen.queryByText('员工001模板')).not.toBeInTheDocument()
    expect(
      screen.getByText(/你还没有任何个人模板。先创建分类/),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/002', undefined)
  })

  it('lets the user switch model, sends it with the current prompt, renders streamed markdown, copies raw markdown, and clears history', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (input === '/api/workspaces/001' && !init) {
        return Promise.resolve(createJsonResponse(buildWorkspaceResponse('001')))
      }

      if (input === '/api/chat/stream') {
        return Promise.resolve(
          createStreamResponse([
            'event: token\ndata: {"delta":"## Title\\n\\n| A | B |\\n| --- | --- |\\n"}\n\n',
            'event: token\ndata: {"delta":"| 1 | 2 |\\n\\n- item"}\n\n',
            'event: done\ndata: {"model":"anthropic/claude-opus-4.6","finish_reason":"stop"}\n\n',
          ]),
        )
      }

      throw new Error(`Unexpected fetch: ${String(input)}`)
    })

    render(<App />)
    await enterWorkspace('001')

    fireEvent.change(screen.getByLabelText('选择模型'), {
      target: { value: 'google/gemini-3.1-pro-preview' },
    })
    fireEvent.change(screen.getByLabelText('输入问题'), {
      target: { value: '只发这一句' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交优化' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/chat/stream',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            prompt: '只发这一句',
            model: 'google/gemini-3.1-pro-preview',
          }),
        }),
      )
    })

    expect(await screen.findByText('只发这一句')).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()

    const copyButtons = await screen.findAllByRole('button', { name: '复制 Markdown' })
    fireEvent.click(copyButtons[0])

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('只发这一句')
    })

    fireEvent.click(copyButtons[1])

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        '## Title\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- item',
      )
    })

    fireEvent.click(screen.getByRole('button', { name: '清空历史' }))

    expect(screen.queryByText('只发这一句')).not.toBeInTheDocument()
    expect(
      screen.getByText(/编辑器现在固定在上方。先从右侧选择官方模板或个人模板/),
    ).toBeInTheDocument()
  })
})
