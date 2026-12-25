export default function SortHeader({ k, sort, onSort, children, align = 'text-right', className = '' }) {
  return (
    <th aria-sort={sort.key === k ? (sort.dir < 0 ? 'descending' : 'ascending') : undefined} className={`px-1.5 font-semibold ${className}`}>
      <button onClick={() => onSort(k)} className={`w-full ${align} ${sort.key === k ? 'text-lane' : ''}`}>
        {children}{sort.key === k ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  )
}
