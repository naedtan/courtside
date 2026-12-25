export default function WeekToggle({ weeks, index, onChange }) {
  return (
    <div role="radiogroup" aria-label="Week" className="flex gap-1">
      {weeks.map((w, i) => (
        <button key={w.week} role="radio" aria-checked={i === index} onClick={() => onChange(i)}
          className={`rounded px-2.5 py-1 text-sm ${i === index ? 'bg-ink font-semibold text-chalk' : 'bg-paper text-muted hover:text-ink'}`}>
          {i === 0 ? 'This week' : 'Next week'}
        </button>
      ))}
    </div>
  )
}
