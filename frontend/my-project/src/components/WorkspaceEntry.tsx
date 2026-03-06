type WorkspaceEntryProps = {
  employeeIdInput: string
  isLoading: boolean
  error: string | null
  onEmployeeIdChange: (value: string) => void
  onSubmit: () => void
}

export default function WorkspaceEntry({
  employeeIdInput,
  isLoading,
  error,
  onEmployeeIdChange,
  onSubmit,
}: WorkspaceEntryProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#f7f5ef_0%,#f1ede3_100%)] px-4">
      <div className="w-full max-w-lg rounded-[28px] border border-stone-200 bg-white p-8 shadow-[0_24px_80px_rgba(15,23,42,0.06)]">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-700">
          Reddit Content Ops
        </p>
        <h1 className="mt-3 font-['Space_Grotesk'] text-3xl font-semibold tracking-tight text-slate-950">
          输入员工编号进入工作台
        </h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">
          只需要输入固定员工编号，不需要密码。进入后会自动加载你自己的个人提示词空间。
        </p>

        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          <label className="block text-sm font-medium text-slate-700" htmlFor="employee-id">
            员工编号
          </label>
          <input
            id="employee-id"
            value={employeeIdInput}
            onChange={(event) => onEmployeeIdChange(event.target.value)}
            maxLength={3}
            inputMode="numeric"
            placeholder="例如 001"
            className="w-full rounded-[18px] border border-stone-200 bg-stone-50 px-4 py-3 text-lg tracking-[0.22em] text-slate-900 outline-none placeholder:tracking-normal placeholder:text-slate-400 focus:border-amber-300 focus:bg-white"
          />

          {error ? (
            <div className="rounded-[18px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isLoading || employeeIdInput.trim().length !== 3}
            className="w-full rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isLoading ? '进入中...' : '进入工作台'}
          </button>
        </form>
      </div>
    </div>
  )
}

