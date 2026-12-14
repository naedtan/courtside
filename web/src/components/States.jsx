export function Notice({ title, children }) {
  return (
    <div className="max-w-xl border-l-4 border-leather bg-paper px-5 py-4">
      <p className="font-display text-xl font-bold">{title}</p>
      <p className="mt-1 text-muted">{children}</p>
    </div>
  )
}

export function Waiting({ title, children }) {
  return (
    <div className="max-w-xl py-10" role="status">
      <div className="h-1 w-48 overflow-hidden rounded bg-rule">
        <div className="h-full w-1/3 animate-[slide_1.4s_ease-in-out_infinite] bg-leather" />
      </div>
      <p className="mt-5 font-display text-3xl font-bold">{title}</p>
      <p className="mt-1 text-muted">{children}</p>
    </div>
  )
}
