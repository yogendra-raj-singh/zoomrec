import React from 'react'

export function Panel({ children, className = '' }) {
  return <div className={`panel ${className}`}>{children}</div>
}

export function SectionLabel({ children, hint }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--color-faint)]">
        {children}
      </span>
      {hint ? <span className="text-[11px] text-[color:var(--color-faint)]">{hint}</span> : null}
    </div>
  )
}

export function Slider({ label, value, min, max, step, unit = '', onChange, disabled, format }) {
  const pct = ((value - min) / (max - min)) * 100
  const shown = format ? format(value) : `${value}${unit}`
  return (
    <div className={disabled ? 'opacity-50' : ''}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-[13px] text-[color:var(--color-text)]">{label}</span>
        <span className="text-[12px] font-semibold tabular-nums text-[color:var(--color-accent)] bg-[color:var(--accent-soft)] px-2 py-0.5 rounded-md">
          {shown}
        </span>
      </div>
      <input
        type="range"
        className="zr-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          background: `linear-gradient(90deg, var(--accent-from) 0%, var(--accent-to) ${pct}%, rgba(255,255,255,0.10) ${pct}%)`,
        }}
        aria-label={label}
      />
    </div>
  )
}

export function Segmented({ options, value, onChange, disabled }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div
      className={`relative grid rounded-[10px] bg-[rgba(255,255,255,0.045)] border border-[color:var(--color-line)] p-[3px] ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      }`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="tablist"
    >
      <div
        className="seg-thumb absolute top-[3px] bottom-[3px] left-[3px] rounded-[7px] transition-transform duration-200 ease-out"
        style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${idx * 100}%)` }}
      />
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`btn-focus relative z-[1] h-8 rounded-[7px] text-[12px] font-medium transition-colors ${
              active ? 'text-[color:var(--color-text)]' : 'text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function ChoiceGrid({ options, value, onChange, disabled, cols = 2 }) {
  return (
    <div
      className={`grid gap-2 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      role="tablist"
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`btn-focus choice-chip h-9 px-2 rounded-[9px] text-[12px] font-medium border transition-all ${
              active ? 'choice-chip-active' : ''
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Select({ value, options, onChange, disabled, ariaLabel }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className="w-full h-9 px-2.5 rounded-lg bg-[rgba(255,255,255,0.05)] border border-[color:var(--color-line)] text-[12px] text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-accent)] disabled:opacity-50"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#12161f] text-white">{o.label}</option>
      ))}
    </select>
  )
}

export function Swatches({ options, value, onChange, disabled }) {
  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      {options.map((o) => {
        const active = value && o.value.toLowerCase() === String(value).toLowerCase()
        return (
          <button
            key={o.value}
            type="button"
            title={o.label}
            aria-label={o.label}
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`btn-focus w-7 h-7 rounded-full border transition-transform ${
              active ? 'scale-110 border-[color:var(--color-accent)] ring-2 ring-[color:var(--accent-soft)]' : 'border-[color:var(--color-line-strong)] hover:scale-105'
            }`}
            style={{ background: o.background || o.value }}
          />
        )
      })}
    </div>
  )
}

export function Toggle({ label, hint, checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`btn-focus w-full flex items-center justify-between gap-3 text-left group ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
    >
      <span className="min-w-0">
        <span className="block text-[13px] text-[color:var(--color-text)] leading-tight">{label}</span>
        {hint ? <span className="block text-[11px] text-[color:var(--color-faint)] mt-0.5 leading-snug">{hint}</span> : null}
      </span>
      <span
        className={`relative shrink-0 w-[38px] h-[22px] rounded-full transition-colors duration-200 border ${
          checked ? 'toggle-on' : 'bg-[rgba(255,255,255,0.07)] border-[color:var(--color-line-strong)]'
        }`}
      >
        <span
          className={`absolute top-[2px] w-[16px] h-[16px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.5)] transition-all duration-200 ${
            checked ? 'left-[18px]' : 'left-[2px]'
          }`}
        />
      </span>
    </button>
  )
}
