import fs from 'node:fs'
import vm from 'node:vm'
import { fetchCatalog } from '../src/srd.js'
import { applyMoveBalance } from '../src/balanceRules.js'
import { types, rarities, gyms, bosses, items, maxHp, neededXp } from '../src/game.js'
import { fetchWeather, regions } from '../src/weather.js'
import { validCatalogMonster } from '../src/validation.js'

// 실제 API만 사용합니다. 브라우저 localStorage에는 접근하지 않습니다.
const memory = new Map()
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
const requests = []
const originalFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  const response = await originalFetch(url, options)
  requests.push({ url: String(url), status: response.status })
  return response
}
const catalog = await fetchCatalog(null, AbortSignal.timeout(25000))
if (!catalog.live || catalog.received !== 68) throw new Error('68종 실제 응답이 완전하지 않아 보고서를 생성하지 않습니다.')
const monsters = Object.values(catalog.dex)
if (!monsters.every(m => validCatalogMonster(m.id, m))) throw new Error('실제 데이터 구조 검증 실패')
const baseline = JSON.parse(fs.readFileSync('reports/balance-data.json', 'utf8')).dex
const approvedChangesOnly = monsters.every(m => JSON.stringify(m) === JSON.stringify({ ...baseline[m.id], moves: applyMoveBalance(m.id, baseline[m.id].moves) }))
if (!approvedChangesOnly) throw new Error('승인한 변경 외 API 또는 변환 결과 차이가 있어 검토가 필요합니다.')
const weather = []
for (const region of Object.values(regions)) {
  try { weather.push({ region: region.id, data: await fetchWeather(region, AbortSignal.timeout(8000)) }) }
  catch (error) { weather.push({ region: region.id, error: error.message }) }
}
const gameSource = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8')
const chart = vm.runInNewContext('(' + gameSource.match(/const chart = ([\s\S]*?)\r?\nconst rarityWeights/)[1] + ')')
const multiplier = (move, defender) => defender.types.reduce((n, type) => n * (chart[move.type]?.[type] ?? 1), 1)
const average = move => (move.min + move.max) / 2
const weaker = []
for (const monster of monsters) {
  for (const later of monster.moves) for (const earlier of monster.moves) {
    if (later.unlockLevel <= earlier.unlockLevel || average(later) >= average(earlier)) continue
    const dominated = later.type === earlier.type && later.min <= earlier.min && later.max <= earlier.max && later.maxPp <= earlier.maxPp
    weaker.push({ monster: monster.name, earlier, later, dominated })
  }
}
const immune = monsters.map(monster => ({ monster,
  targets: monsters.filter(defender => monster.moves.every(move => multiplier(move, defender) === 0)),
  initialTargets: monsters.filter(defender => monster.moves.filter(move => move.unlockLevel === 1).every(move => multiplier(move, defender) === 0)),
})).filter(row => row.targets.length || row.initialTargets.length)
const e = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
const table = (headers, rows) => `<div class="scroll"><table><thead><tr>${headers.map(h => `<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${e(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const names = list => list.map(m => m.name).join(', ') || '없음'
const typeNames = monster => monster.types.map(t => types[t]).join(' / ')
const moveLabel = move => `${move.name} [${types[move.type]}] ${move.min}~${move.max}, PP ${move.maxPp}, Lv.${move.unlockLevel}, 평균 ${average(move)}`
const enemyRow = (id, level) => {
  const m = catalog.dex[id], moves = m.moves.filter(move => move.unlockLevel <= level)
  const pp = moves.reduce((sum, move) => sum + move.maxPp, 0)
  const budget = moves.reduce((sum, move) => sum + average(move) * move.maxPp, 0)
  return [m.name, level, typeNames(m), maxHp(m, level), moves.map(moveLabel).join('\n'), pp, budget]
}
const stamp = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
let html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>다이스 와일드 — 현재 전투 밸런스 분석</title>
<style>body{font:15px/1.7 system-ui,sans-serif;color:#192d23;background:#f5f7f4;margin:0}main{max-width:1440px;padding:32px;margin:auto}h1,h2{line-height:1.3}h2{margin-top:42px}p{max-width:1000px}.scroll{overflow:auto;margin:16px 0}table{border-collapse:collapse;background:white;width:100%;font-size:13px}td,th{border:1px solid #d3ddd5;padding:8px;text-align:left;vertical-align:top;white-space:pre-line}th{background:#e2ebe2}a{color:#21634c}.notice{padding:16px;background:#e5eee4;border-left:4px solid #427455}nav{display:flex;gap:16px;flex-wrap:wrap}@media print{main{padding:0}.scroll{overflow:visible}table{font-size:10px}tr{break-inside:avoid}}</style><main>
<h1>다이스 와일드 현재 전투 밸런스</h1><p>생성: ${e(stamp)} KST · 실제 D&D API 68/68종 · 현재 작업 코드 기준</p>
<p class="notice">2026-11-30 승인한 상성 3곳과 27개 기술 최소 피해 조정을 반영했습니다. 기존 실제 API 스냅샷과 비교해 승인 범위 밖 차이가 없음을 확인했습니다. 오류 테스트의 모의 데이터는 이 보고서에 사용하지 않았습니다. 난이도는 정적 수치 분석이며 실제 플레이 승률이 아닙니다. 변경 전 자료는 balance-analysis.html에 보존되어 있습니다.</p>
<nav>${[['types','상성표'],['monsters','68종 HP'],['moves','전체 기술'],['weaker','상위 기술 역전'],['immune','공격 무효'],['challenges','체육관·보스'],['growth','성장·아이템'],['api','API 검증']].map(([id,label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>
<h2 id="types">전체 타입 상성표</h2><p>행은 공격 기술 타입, 열은 방어 타입입니다. 복합 타입은 배율을 곱합니다. 피해는 round((균등 추첨 정수 + 강화 3) × 배율)입니다. 2d6을 실제 두 번 굴려 합산하지 않습니다.</p>`
html += table(['공격 ↓ / 방어 →', ...Object.values(types)], Object.keys(types).map(a => [types[a], ...Object.keys(types).map(d => chart[a]?.[d] ?? 1)]))
html += '<h2 id="monsters">68종 HP와 해금</h2><p>게임 HP = 기본 HP + (레벨−1)×4. 표의 Lv.5·10은 비교용이며 등장 레벨을 의미하지 않습니다.</p>'
html += table(['몬스터 / ID', '원본 HP', '게임 Lv.1 HP', 'Lv.5 HP', 'Lv.10 HP', 'CR', '등급', '타입', '필요 배지', '서식지'], monsters.map(m => [m.name+' / '+m.id, m.rawHp, m.hp, maxHp(m,5), maxHp(m,10), m.cr, rarities[m.rarity], typeNames(m), m.unlockBadges, m.habitats.map(h => regions[h].name).join(', ')]))
html += '<h2 id="moves">몬스터별 전체 기술</h2><p>기본 변환은 원본 주사위에서 범위를 구한 뒤 일반/희귀/영웅/전설급/보스 상한 12/15/19/22/26으로 축소하고 동일 범위 중복 시 최소값을 올립니다. 기본 변환의 PP = max(3, 15−floor((최소+최대)/2)−기술순서×2)입니다. 이후 승인한 27개 기술의 최소값만 별도로 보정하며 최대값·PP·해금 레벨은 기존 값을 유지하므로 보정 후 범위로 PP를 다시 계산하지 않습니다. 표는 상성 적용 전 평균값입니다.</p>'
html += table(['몬스터', '기술 이름', '타입', '원본 피해 주사위', '최소', '최대', '평균', '최대 PP', '해금 Lv.'], monsters.flatMap(m => m.moves.map(move => [m.name, move.name, types[move.type], move.damage.map(d => d.dice+' '+d.kind).join(' + '), move.min, move.max, average(move), move.maxPp, move.unlockLevel])))
html += `<h2 id="weaker">상위 기술의 평균 피해가 낮은 사례 (${weaker.length}쌍)</h2><p>뒤에 해금되는 기술과 모든 앞선 기술을 비교했습니다. 타입이 다르면 상성 활용에 따라 유리할 수 있습니다. '같은 타입·범위·PP 불리'는 동일 타입에서 범위의 양 끝과 PP가 모두 이전 기술 이하인 경우입니다. 단순 평균 하락과 구분해야 합니다. 평균이 같은 기술의 PP 차이는 전체 기술 표에서 확인할 수 있습니다.</p>`
html += table(['몬스터', '먼저 해금되는 기술', '나중에 해금되는 기술', '판정'], weaker.map(w => [w.monster, moveLabel(w.earlier), moveLabel(w.later), w.dominated ? '같은 타입·범위·PP 불리' : w.earlier.type === w.later.type ? '같은 타입 평균 하락, 범위·PP 비교 필요' : '평균 하락, 타입이 달라 직접 우열 단정 불가']))
html += '<h2 id="immune">모든 공격이 무효가 되는 조합</h2><p>실제 68종의 복합 타입까지 비교했습니다. 전체 기술 해금 시에도 무효인지와 Lv.1 기술만 사용할 때 무효인지를 구분합니다. 상대에게 피해를 못 준다는 뜻이며 상대 공격에도 면역이라는 뜻은 아닙니다. 파워 씨앗도 0배를 해결하지 못합니다.</p>'
html += table(['공격 몬스터', '전체 기술 타입', '모든 기술을 해금해도 피해 0인 상대', 'Lv.1에서 피해 0인 상대'], immune.map(r => [r.monster.name, [...new Set(r.monster.moves.map(m => types[m.type]))].join(', '), names(r.targets), names(r.initialTargets)]))
html += '<h2 id="challenges">체육관·보스 난이도</h2><p>표의 공격 예산은 각 기술의 평균 피해×최대 PP를 합산한 값입니다. 상성 1배·강화 없음 기준이며 플레이어의 선제 처치와 회복, 상대 기술 무작위 선택은 반영하지 않았습니다. 실제 전투 시뮬레이션이나 승률이 아닙니다.</p>'
for (const [index,gym] of gyms.entries()) {
  html += `<h3>${e(gym.name)} — 배지 ${index}개부터 도전</h3>`
  html += table(['상대', 'Lv.', '타입', 'HP', '사용 가능 기술', '총 PP', '중립 공격 예산'], gym.foes.map((id,i) => enemyRow(id,gym.level+i)))
  const totalHp = gym.foes.reduce((sum,id,i) => sum + maxHp(catalog.dex[id],gym.level+i),0)
  html += `<p>연속 상대 HP 합계 ${totalHp}. 상대별 경험치 ${7+gym.level*4}, ${7+(gym.level+1)*4}. 완료 시 65코인과 ${e(gym.badge)}. 최대 6마리 팀, 자발적 교체·아이템은 턴 소비 및 반격, 전투 불능 후 강제 교체는 무료입니다. 연속전 사이 캠프 회복은 없습니다. 보스와 체육관의 HP·레벨은 유지했으며 실제 승률은 플레이 검증이 필요합니다.</p>`
}
html += '<h3>보스 6종</h3>'
html += table(['보스', 'Lv.', '타입', 'HP', '사용 가능 기술', '총 PP', '중립 공격 예산'], bosses.map(b => enemyRow(b.id,b.level)))
html += '<p>모두 배지 3개 필요. 타라스크는 다른 보스 5종 격파가 추가 조건입니다. 경험치는 19+레벨×4, 코인은 47+레벨×3입니다. 상대도 사용 가능한 PP가 소진되면 일반 타입 1~4 기본 공격을 사용합니다. 타라스크의 일반 공격은 바위에 0.5배입니다. 기본 공격은 기존 총 PP 공격 예산에 포함되지 않으며 HP와 레벨만으로 난이도를 판단할 수 없습니다. 플레이어 레벨 상한은 기존대로 없습니다.</p>'
html += '<h2 id="growth">레벨업 경험치와 아이템</h2><p>현재 레벨에서 다음 레벨까지 필요 XP = 레벨×12. Lv.1부터 목표 레벨 L까지 누적 XP = 6×L×(L−1). 레벨 상승 시 HP +4, 기술은 보유 수에 따라 Lv.1·3·5·8 해금. 레벨 상한은 별도로 없습니다.</p>'
html += table(['현재 레벨', '다음 레벨 필요 XP', 'Lv.1에서 현재 레벨까지 누적 XP'], Array.from({length:30},(_,i)=>[i+1,neededXp(i+1),6*(i+1)*i]))
const itemRules = {
  capsule: '야생 HP 45% 이하에서만 사용. 실패하면 18% 도주, 그 외 반격.',
  power: '중복 불가. 전투 중 사용은 턴 소비 및 상대 반격.',
  growth: '전투 밖에서만 현재 출전 중인 생존 동료에게 사용. 기존 경험치 유지.',
}
html += table(['아이템', '가격', '효과', '현재 사용 규칙'], Object.entries(items).map(([id, item]) => [
  item.name, item.price, item.description, itemRules[id] ?? '최대 상태에서는 사용 불가. 전투 중 사용은 턴 소비 및 상대 반격.',
]))
html += '<p>캡슐은 기본 포획식에 0.23을 더한 뒤 등급 계수를 적용합니다. 기본 포획은 무료입니다. 캠프는 전투 밖에서 팀 전체 HP·PP를 무료 회복합니다. 포획은 승리와 동일한 보상을 주며 포획 몬스터의 PP는 완전히 회복됩니다. 파워 씨앗은 공격할 때 소모되므로 후퇴·캠프 회복 후에도 남아 있을 수 있습니다.</p>'
html += '<h2 id="api">실제 API 검증 기록</h2><p>D&D 실제 상세 응답 68/68종, 전체 구조 검증 통과, 기존 스냅샷과 비교해 승인한 기술 최소 피해 변경만 확인했습니다. 테스트 데이터나 게임 저장은 이 보고서에 포함하지 않았습니다.</p>'
html += table(['날씨 지역', '조회 결과'], weather.map(w => [regions[w.region].name, w.error || `${w.data.label} ${w.data.temperature}℃ / ${w.data.time} KST`]))
html += table(['요청 URL', 'HTTP 상태'], requests.map(r => [r.url,r.status]))
html += '<p>출처: <a href="https://docs.dnd5eapi.co/">D&D 5e SRD API</a>, <a href="https://open-meteo.com/en/docs">Open-Meteo</a>. D&D SRD 5.1 © Wizards of the Coast LLC, CC BY 4.0. 이름 번역, HP·공격 범위·PP·상성은 다이스 와일드 규칙으로 변형되었습니다. Open-Meteo 데이터 CC BY 4.0.</p></main></html>'
fs.mkdirSync('reports', { recursive: true })
fs.writeFileSync('reports/balance-current.html', html)
fs.writeFileSync('reports/balance-current.json', JSON.stringify({ generatedAt:new Date().toISOString(), source:'live-api', approvedChangesOnly, requests, weather, chart, dex:catalog.dex }, null,2))
console.log(JSON.stringify({liveSpecies:monsters.length,moves:monsters.reduce((n,m)=>n+m.moves.length,0),approvedChangesOnly,weakerPairs:weaker.length,dominatedPairs:weaker.filter(w=>w.dominated).length,immuneAttackers:immune.filter(r=>r.targets.length).length,weatherSuccesses:weather.filter(w=>!w.error).length,report:'reports/balance-current.html'}))
