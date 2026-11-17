import { useState } from 'react'
import { convertPace, paceFromParts, paceParts, type Pace, type PaceUnit } from '../lib/pace'

interface Props {
  pace: Pace | null
  /** Called with null when the boxes are emptied. Half-typed paces aren't reported. */
  onChange: (pace: Pace | null) => void
}

/** Minutes and seconds boxes (number keypad on a phone) plus a /mi ⇄ /km switch. */
export function PaceInput({ pace, onChange }: Props) {
  const [unit, setUnit] = useState<PaceUnit>(pace?.unit ?? 'mi')
  const [[min, sec], setParts] = useState<[string, string]>(pace ? paceParts(pace.secondsPerUnit) : ['', ''])
  const invalid = (min !== '' || sec !== '') && paceFromParts(min, sec) === null

  function edit(nextMin: string, nextSec: string) {
    setParts([nextMin, nextSec])
    if (nextMin === '' && nextSec === '') return onChange(null)
    const seconds = paceFromParts(nextMin, nextSec)
    if (seconds !== null) onChange({ secondsPerUnit: seconds, unit })
  }

  function switchUnit() {
    const next: PaceUnit = unit === 'mi' ? 'km' : 'mi'
    setUnit(next)
    const seconds = paceFromParts(min, sec)
    if (seconds === null) return
    const converted = convertPace({ secondsPerUnit: seconds, unit }, next)
    setParts(paceParts(converted.secondsPerUnit))
    onChange(converted)
  }

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 2)

  return (
    <div className={`pace-input ${invalid ? 'invalid' : ''}`}>
      <label htmlFor="pace-min">Pace</label>
      <input
        id="pace-min"
        inputMode="numeric"
        pattern="[0-9]*"
        placeholder="9"
        aria-label="Pace minutes"
        aria-invalid={invalid}
        value={min}
        onChange={(e) => edit(digits(e.target.value), sec)}
      />
      <span aria-hidden="true">:</span>
      <input
        inputMode="numeric"
        pattern="[0-9]*"
        placeholder="30"
        aria-label="Pace seconds"
        aria-invalid={invalid}
        value={sec}
        onChange={(e) => edit(min, digits(e.target.value))}
      />
      <button
        type="button"
        className="unit-button"
        onClick={switchUnit}
        aria-label={`Per ${unit === 'mi' ? 'mile' : 'kilometer'}. Switch to per ${unit === 'mi' ? 'kilometer' : 'mile'}`}
      >
        /{unit}
      </button>
    </div>
  )
}
