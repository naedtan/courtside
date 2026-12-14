import { useState } from 'react'
import { headshot } from '../lib/api'

export default function Headshot({ id, name = '', className = 'h-9 w-9' }) {
  const [failed, setFailed] = useState(false)
  const initials = name.split(' ').map((w) => w[0]).slice(0, 2).join('')
  if (failed) {
    return (
      <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-full bg-lane-soft font-display font-bold text-lane`}>
        {initials}
      </span>
    )
  }
  return (
    <img src={headshot(id)} alt="" loading="lazy" onError={() => setFailed(true)}
      className={`${className} shrink-0 rounded-full bg-lane-soft object-cover`} />
  )
}
