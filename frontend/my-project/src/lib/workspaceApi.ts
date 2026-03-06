import type {
  PersonalPrompt,
  PromptCategory,
  WorkspaceBootstrap,
} from '../types/workspace'

type CategoryPayload = {
  name: string
}

type PromptPayload = {
  categoryId: string
  title: string
  description: string
  content: string
}

async function request<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init)

  if (!response.ok) {
    let message = 'Request failed.'
    try {
      const payload = await response.json()
      message = payload.detail ?? message
    } catch {
      message = response.statusText || message
    }
    throw new Error(message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export async function getWorkspaceBootstrap(employeeId: string) {
  return request<WorkspaceBootstrap>(`/api/workspaces/${employeeId}`)
}

export async function createPromptCategory(employeeId: string, payload: CategoryPayload) {
  return request<PromptCategory>(`/api/workspaces/${employeeId}/categories`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
}

export async function renamePromptCategory(
  employeeId: string,
  categoryId: string,
  payload: CategoryPayload,
) {
  return request<PromptCategory>(
    `/api/workspaces/${employeeId}/categories/${categoryId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  )
}

export async function deletePromptCategory(employeeId: string, categoryId: string) {
  return request<void>(`/api/workspaces/${employeeId}/categories/${categoryId}`, {
    method: 'DELETE',
  })
}

export async function createPersonalPrompt(employeeId: string, payload: PromptPayload) {
  return request<PersonalPrompt>(`/api/workspaces/${employeeId}/prompts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      category_id: payload.categoryId,
      title: payload.title,
      description: payload.description,
      content: payload.content,
    }),
  })
}

export async function updatePersonalPrompt(
  employeeId: string,
  promptId: string,
  payload: PromptPayload,
) {
  return request<PersonalPrompt>(`/api/workspaces/${employeeId}/prompts/${promptId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      category_id: payload.categoryId,
      title: payload.title,
      description: payload.description,
      content: payload.content,
    }),
  })
}

export async function deletePersonalPrompt(employeeId: string, promptId: string) {
  return request<void>(`/api/workspaces/${employeeId}/prompts/${promptId}`, {
    method: 'DELETE',
  })
}
