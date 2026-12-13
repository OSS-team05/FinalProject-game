import { types, weatherEncounterChance } from './game'
import { weatherEncounterType } from './weather'

export default function WeatherPanel({ region, weather }) {
  const forecast = weather?.data
  const type = weatherEncounterType(forecast)

  return (
    <aside className="region-weather">
      <h3>{region.name} 날씨</h3>
      <p>{region.city} · 현재 날씨</p>
      <div className="weather-readout" aria-live="polite" aria-atomic="true">
        {forecast ? (
          <>
            <div className="weather-current">
              <span className="weather-symbol" aria-hidden="true">
                {forecast.icon}
              </span>
              <strong>{forecast.label}</strong>
              <span className="temperature">{forecast.temperature} °C</span>
            </div>
            <p className="weather-time">한국시간 {forecast.time} 기준</p>
            {forecast.windSpeed != null && <p className="weather-time">풍속 {forecast.windSpeed} km/h</p>}
            {type && <p className="key-guide">등장 조건을 충족한 {types[type]} 몬스터와 {weatherEncounterChance * 100}% 확률로 조우 가능</p>}
          </>
        ) : (
          <>
            <p>{weather?.failed ? '날씨를 불러오지 못했습니다.' : '날씨를 불러오는 중…'}</p>
            {weather?.message && <details><summary>오류 상세</summary><p>{weather.message}</p></details>}
          </>
        )}
      </div>
      <p className="weather-credit">
        날씨 데이터 <a href="https://open-meteo.com/">Open-Meteo</a> ·{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
      </p>
    </aside>
  )
}
