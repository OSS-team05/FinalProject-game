import { apiError, requestJson } from './api.js'

export const defaultRegion = 'forest'
export const regions = {
  forest: { id: 'forest', name: '초록숲', city: '서울', latitude: 37.5665, longitude: 126.978, badges: 0 },
  cave: { id: 'cave', name: '석회 동굴', city: '단양', latitude: 36.9845, longitude: 128.3655, badges: 0 },
  sea: { id: 'sea', name: '물안개 바다', city: '제주', latitude: 33.4996, longitude: 126.5312, badges: 1 },
  snow: { id: 'snow', name: '서리 설산', city: '대관령', latitude: 37.6771, longitude: 128.7183, badges: 1 },
  volcano: { id: 'volcano', name: '잿불 화산', city: '서귀포', latitude: 33.3617, longitude: 126.5292, badges: 2 },
  ruins: { id: 'ruins', name: '고대 유적', city: '경주', latitude: 35.8562, longitude: 129.2248, badges: 2 },
}
export const weatherInterval = 15 * 60 * 1000

const weatherGroups = [
  { codes: [0, 1], label: '맑음', icon: '☀', type: 'fire' },
  { codes: [2, 3], label: '구름', icon: '☁', type: null },
  { codes: [45, 48], label: '안개', icon: '≋', type: 'leaf' },
  { codes: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], label: '비', icon: '☂', type: 'water' },
  { codes: [71, 73, 75, 77, 85, 86], label: '눈', icon: '❄', type: 'ice' },
  { codes: [95, 96, 99], label: '뇌우', icon: 'ϟ', type: 'water' },
]
const cache = new Map()

const encounterTypes = { 비: 'water', 눈: 'ice', 뇌우: 'lightning' }
const strongWindKmh = 30

export function getCachedWeather(region) {
  const cached = cache.get(region.id)
  return cached && Date.now() - cached.fetchedAt < weatherInterval ? cached.weather : null
}

export function weatherEncounterType(weather) {
  if (!weather) return null
  if (encounterTypes[weather.label]) return encounterTypes[weather.label]
  if (weather.windSpeed >= strongWindKmh) return 'wind'
  return weather.code === 0 && weather.isDay ? 'fire' : null
}

export async function fetchWeather(region, signal) {
  const cached = getCachedWeather(region)
  if (cached) return cached

  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: region.latitude,
    longitude: region.longitude,
    current: 'temperature_2m,weather_code,is_day,wind_speed_10m',
    timezone: 'Asia/Seoul',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
  })
  const data = await requestJson(url, { signal, service: 'Open-Meteo', target: region.id })
  const current = data?.current
  if (
    !Number.isInteger(current?.weather_code) ||
    !Number.isFinite(current?.temperature_2m) ||
    typeof current?.time !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time)
  ) {
    throw apiError('Open-Meteo', region.id, url, 200, '현재 기온, 날씨 코드 또는 시각 형식 오류')
  }
  const condition = weatherGroups.find(({ codes }) => codes.includes(current.weather_code))
  const weather = {
    label: condition?.label ?? '날씨 미분류',
    icon: condition?.icon ?? '☁',
    type: condition?.type ?? null,
    code: current.weather_code,
    isDay: current.is_day === 1,
    windSpeed: Number.isFinite(current.wind_speed_10m) && current.wind_speed_10m >= 0 ? current.wind_speed_10m : null,
    temperature: current.temperature_2m,
    time: current.time.slice(11),
  }
  cache.set(region.id, { fetchedAt: Date.now(), weather })
  return weather
}
