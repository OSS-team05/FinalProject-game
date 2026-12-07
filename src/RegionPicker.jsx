import { useEffect, useRef, useState } from 'react'
import { handleGameGridKeys } from './gameKeys'
import { regionArtStyle } from './regionArt'
import { fetchWeather, regions } from './weather'
import WeatherPanel from './WeatherPanel'

export default function RegionPicker({ current, badges, onChoose, onClose }) {
  const dialog = useRef(null)
  const [preview, setPreview] = useState(current)
  const [forecast, setForecast] = useState(null)
  const region = regions[preview]

  useEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    const firstOption = element.querySelector('[aria-current="location"]:not(:disabled)') ||
      element.querySelector('.region-option:not(:disabled)')
    firstOption?.focus()
  }, [])

  useEffect(() => {
    const request = new AbortController()
    let mounted = true
    const timeout = setTimeout(() => request.abort(), 8000)
    fetchWeather(region, request.signal)
      .then((data) => { if (mounted) setForecast({ id: region.id, data }) })
      .catch((error) => { if (mounted) setForecast({ id: region.id, failed: true, message: error.message }) })
      .finally(() => clearTimeout(timeout))
    return () => {
      mounted = false
      clearTimeout(timeout)
      request.abort()
    }
  }, [region])

  return (
    <dialog className="region-picker" ref={dialog} onClose={onClose} aria-labelledby="regions-heading">
      <div className="region-picker-title">
        <h2 id="regions-heading">탐험 지역</h2>
        <button type="button" className="game-command" onClick={() => dialog.current.close()}>닫기</button>
      </div>
      <p className="key-guide">방향키 / WASD 이동 · Enter 선택 · Esc 닫기</p>
      <div className="region-picker-body">
      <div className="region-grid" onKeyDown={handleGameGridKeys}>
        {Object.values(regions).map((area) => {
          const locked = area.badges > badges
          const selected = current === area.id
          return (
            <button type="button" key={area.id} className="region-option" disabled={locked} onFocus={() => setPreview(area.id)}
              aria-current={selected ? 'location' : undefined} onClick={() => {
                dialog.current.close()
                if (!selected) onChoose(area.id)
              }}>
              <span aria-hidden="true" className="region-thumb" data-region={area.id} style={regionArtStyle(area.id)} />
              <strong>{area.name}</strong>
              <span>{locked ? `배지 ${area.badges}개 필요` : selected ? '현재 지역' : area.city}</span>
            </button>
          )
        })}
      </div>
      <WeatherPanel region={region} weather={forecast?.id === region.id ? forecast : null} />
      </div>
    </dialog>
  )
}
