export type PromptCategory = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export type PersonalPrompt = {
  id: string
  categoryId: string
  title: string
  description: string
  content: string
  createdAt: string
  updatedAt: string
}

export type WorkspaceBootstrap = {
  employeeId: string
  categories: PromptCategory[]
  prompts: PersonalPrompt[]
}
