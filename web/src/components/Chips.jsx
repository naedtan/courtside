export default function Chips({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {[[null, 'All'], ...options].map(([id, text]) => (
        <button
          key={id ?? 'all'}
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={`shrink-0 rounded px-2.5 py-1 text-sm ${value === id ? 'bg-ink font-semibold text-chalk' : 'bg-paper text-muted hover:text-ink'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
