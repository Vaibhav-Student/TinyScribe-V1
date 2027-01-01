import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './Artwork'

export function LanguagePicker({ languages, value, disabled, onChange }) {
  const id = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const list = useRef(null)
  const codes = Object.keys(languages)
  const [active, setActive] = useState(null)
  const open = active !== null && !disabled

  useLayoutEffect(() => {
    if (!open) return
    function position() {
      const rect = trigger.current.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom - 20
      const above = rect.top - 20
      const flip = below < list.current.scrollHeight + 2 && above > below
      list.current.classList.toggle('above', flip)
      list.current.style.maxHeight = Math.max(48, flip ? above : below) + 'px'
    }
    function dismiss(event) {
      if (!root.current.contains(event.target)) setActive(null)
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setActive(null)
    if (open) list.current.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [active, disabled, open])

  function select(code) {
    setActive(null)
    onChange(code)
    trigger.current.focus({ preventScroll: true })
  }

  function handleKey(event) {
    const { key } = event
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const index = codes.indexOf(active ?? value)
    if (key === 'Tab') {
      setActive(null)
      return
    }
    if (key === 'Escape') setActive(null)
    else if (key === 'Enter' || key === ' ') {
      if (open) select(active)
      else setActive(value)
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1
      setActive(codes[(index + step + codes.length) % codes.length])
    } else if (key === 'Home') setActive(codes[0])
    else if (key === 'End') setActive(codes.at(-1))
    else if (/^[a-z]$/i.test(key)) {
      const match = codes.find(code => languages[code].toLowerCase().startsWith(key.toLowerCase()))
      if (match) setActive(match)
    } else return
    event.preventDefault()
  }

  return <div className="picker" ref={root}>
    <button type="button" ref={trigger} className="language" role="combobox"
      aria-label="Spoken language" aria-expanded={open} aria-controls={id}
      aria-activedescendant={open ? id + active : undefined} disabled={disabled}
      onKeyDown={handleKey} onBlur={() => setActive(null)}
      onClick={() => setActive(open ? null : value)}>
      <Icon name="globe" size={19}/>
      <span className="field-label">Spoken language</span>
      <span>{languages[value]}</span>
      <Icon name="down" size={16}/>
    </button>
    <ul id={id} ref={list} hidden={!open} className="language-list" role="listbox" aria-label="Spoken language">
      {codes.map(code => <li key={code} id={id + code} role="option" aria-selected={value === code}
        data-active={active === code || undefined} onMouseDown={event => event.preventDefault()}
        onClick={() => select(code)}>
        {languages[code]}
        {value === code && <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20">
          <path d="m4 10 4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
      </li>)}
    </ul>
  </div>
}
