import fs from 'node:fs'
import assert from 'node:assert/strict'
import { fetchCatalog } from '../src/srd.js'
import { fetchWeather, regions } from '../src/weather.js'
import { validCatalogMonster } from '../src/validation.js'
import { applyMoveBalance } from '../src/balanceRules.js'

// 실제 네트워크만 사용합니다. 테스트용 메모리 저장소이며 브라우저 저장에는 접근하지 않습니다.
const data = new Map(), requests = [], rawMonsters = {}
globalThis.localStorage = { get length(){ return data.size }, key:i=>[...data.keys()][i], getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v) }
const originalFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  try {
    const response = await originalFetch(url, options)
    requests.push({url:String(url),status:response.status})
    if (response.ok && String(url).includes('/monsters/')) rawMonsters[String(url).split('/').pop()] = await response.clone().json()
    return response
  } catch (error) {
    requests.push({url:String(url),status:null,error:error.message}); throw error
  }
}
const result = { source:'live-api', checkedAt:new Date().toISOString(), requests, dnd:null, weather:[] }
try {
  const catalog = await fetchCatalog(null, AbortSignal.timeout(45000))
  assert.equal(catalog.received,68)
  assert.equal(catalog.live,true)
  const old = JSON.parse(fs.readFileSync('reports/balance-data.json','utf8')).dex
  for (const monster of Object.values(catalog.dex)) {
    assert.ok(validCatalogMonster(monster.id,monster))
    assert.equal(monster.originalName,rawMonsters[monster.id].name)
    assert.deepEqual(monster,{...old[monster.id],moves:applyMoveBalance(monster.id,old[monster.id].moves)})
  }
  result.dnd={received:catalog.received,failures:catalog.failures,validated:true,approvedChangesOnly:true}
} catch(error) { result.dnd={error:error.message} }
for (const region of Object.values(regions)) {
  try { result.weather.push({region:region.id,data:await fetchWeather(region,AbortSignal.timeout(10000))}) }
  catch(error) { result.weather.push({region:region.id,error:error.message}) }
}
fs.writeFileSync('reports/live-verification.json',JSON.stringify(result,null,2))
console.log(JSON.stringify({dnd:result.dnd,weather:result.weather,requests:requests.length},null,2))
if (result.dnd.error || result.weather.some(entry=>entry.error)) process.exitCode=1
