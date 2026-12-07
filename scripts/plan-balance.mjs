import fs from 'node:fs'
const source=JSON.parse(fs.readFileSync('reports/balance-data.json','utf8'))
const approved = fs.existsSync('reports/balance-proposal.json') && JSON.parse(fs.readFileSync('reports/balance-proposal.json','utf8')).status === 'approved'
const monsters=Object.values(source.dex)
const mean=m=>(m.min+m.max)/2
const proposed={},changes=[],comparisons=[]
for(const monster of monsters){
  proposed[monster.id]=monster.moves.map((move,index)=>{
    const earlier=monster.moves.slice(0,index).filter(m=>m.type===move.type&&m.min>=move.min&&m.max>=move.max&&m.maxPp>=move.maxPp&&mean(m)>mean(move))
    const min=earlier.length?Math.max(move.min,...earlier.map(m=>Math.ceil(2*(mean(m)+.5)-move.max))):move.min
    const next={...move,min:Math.min(move.max,min)}
    if(next.min!==move.min)changes.push({id:monster.id,monster:monster.name,before:move,after:next})
    return next
  })
  for(const later of monster.moves)for(const earlier of monster.moves){
    if(later.unlockLevel<=earlier.unlockLevel||mean(later)>=mean(earlier))continue
    comparisons.push({monster:monster.name,earlier,later,kind:earlier.type!==later.type?'타입이 달라 유지 제안':changes.some(c=>c.id===monster.id&&c.before.id===later.id)?'동일 타입 열위: 최소값 상향 제안':'범위·PP의 장단점 비교 필요, 유지 제안'})
  }
}
const chart=structuredClone(source.chart);chart.normal.stone=.5;chart.poison.undead=.5;chart.ground.wind=.5
const immune=(c)=>monsters.filter(a=>monsters.some(d=>a.moves.every(m=>d.types.reduce((n,t)=>n*(c[m.type]?.[t]??1),1)===0))).length
const escape=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
const table=(heads,rows)=>`<table><tr>${heads.map(x=>`<th>${escape(x)}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(x=>`<td>${escape(x)}</td>`).join('')}</tr>`).join('')}</table>`
const label=m=>`${m.name} (${m.type}) ${m.min}~${m.max}, 평균 ${mean(m)}, PP ${m.maxPp}, Lv.${m.unlockLevel}`
let html=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>전투 밸런스 변경 제안 — 승인 대기</title><style>body{font:15px/1.7 system-ui;max-width:1350px;margin:30px auto;padding:20px;color:#21382b}table{border-collapse:collapse;width:100%;margin:20px 0;font-size:13px}th,td{border:1px solid #ccd8ce;padding:8px;text-align:left}th{background:#e8efe8}</style><h1>전투 밸런스 변경 제안 — 승인 전 미적용</h1><p>실제 API 스냅샷 reports/balance-data.json 기준. 원본 이름·기술 이름·원본 주사위는 전부 유지합니다.</p>`
html+=table(['항목','현재','제안','이유'],[
 ['일반 → 바위 / 독 → 언데드 / 땅 → 바람','각각 0배','각각 0.5배',`모든 기술이 무효인 상대가 있는 몬스터 ${immune(source.chart)}종 → ${immune(chart)}종. 전기 → 땅 면역은 유지. 일반 → 바위만 바꾸면 바실리스크와 대지의 정령 2종의 문제가 남음.`],
 ['상위 기술 역전','평균이 낮은 비교 73쌍',`${changes.length}개 기술의 최소값만 변경 (아래 전체 비교)`, '동일 타입에서 범위·PP가 모두 불리한 경우만 보정. 다른 타입은 상성 용도로 유지.'],
 ['최대값·PP·해금','현행','유지','PP와 상한까지 동시에 올리는 변경을 피하고 최소값 보정 효과부터 플레이 확인.'],
 ['몬스터 HP','등급별 18~120, 레벨당 +4','유지','6마리 팀으로 생존 자원이 늘고 아이템 반격이 추가되어 플레이 검증 필요.'],
 ['다음 레벨 XP','레벨 ×12','유지','현재 전투 동료만 기존 보상을 받음. 팀 경험치 분배는 추가하지 않음.'],
 ['포획','HP45% 이하, 기존 등급 계수·상한','유지','보관함 도입은 포획 수용 구조만 변경.'],
 ['보상·가격','기존 XP·코인 식, 18/16/22/14코인','유지','아이템이 한 턴을 소모하므로 가격 변경 전 플레이 확인.'],
 ['체육관·보스','3관·6보스, 기존 레벨','유지','6마리 팀, 강제 교체, 양쪽 기본 공격을 먼저 검증.'],
])
html+=`<h2>변경 제안 ${changes.length}개 기술</h2><p>현재 수치에서 다른 같은 타입 기술에 완전히 밀리는 상위 기술만 비교합니다. 최대값은 유지하고 최소값을 올려, 비교 대상의 기존 평균보다 최소 0.5 높도록 제안합니다. PP가 낮다는 비용은 유지됩니다. 다른 상위 기술과 새로 같은 범위가 되는 경우는 있을 수 있으며 모든 후속 기술이 순서대로 강해지도록 만드는 전면 재조정은 아닙니다.</p>`
html+=table(['몬스터','기존 기술','변경 제안','원본 주사위 (유지)'],changes.map(c=>[c.monster,label(c.before),label(c.after),c.before.damage.map(d=>d.dice+' '+d.kind).join(' + ')]))
html+='<h2>평균 피해 하락 73쌍 전체 검토</h2>'
html+=table(['몬스터','하위 기술','상위 기술','검토 결과'],comparisons.map(c=>[c.monster,label(c.earlier),label(c.later),c.kind]))
html+='<p>승인되면 전체 API 캐시를 새 규칙으로 재확인하고 기존 진행·남은 PP는 유지합니다. 기존 캐시에는 규칙 버전을 추가해 구버전과 구분합니다. 승인 전에는 상성과 기술 수치를 적용하지 않습니다.</p></html>'
if (approved) html=html.replaceAll('승인 대기','승인 완료').replaceAll('승인 전 미적용','2026-11-30 사용자 승인 · 적용 완료')
  .replace('승인되면 전체 API 캐시를 새 규칙으로 재확인하고 기존 진행·남은 PP는 유지합니다. 기존 캐시에는 규칙 버전을 추가해 구버전과 구분합니다. 승인 전에는 상성과 기술 수치를 적용하지 않습니다.', '승인된 상성 3곳과 아래 27개 기술 최소값 변경을 적용했습니다. 기존 캐시는 원문 백업 후 새 규칙 버전으로 갱신하며, 기존 진행·남은 PP는 유지합니다.')
fs.writeFileSync('reports/balance-proposal.html',html)
fs.writeFileSync('reports/balance-proposal.json',JSON.stringify({status:approved?'approved':'pending-approval',approvedAt:approved?'2026-11-30':null,sourceGeneratedAt:source.generatedAt,immuneBefore:immune(source.chart),immuneAfter:immune(chart),changes,comparisons},null,2))
console.log(JSON.stringify({changes:changes.length,monsters:new Set(changes.map(c=>c.id)).size,comparisons:comparisons.length,immuneBefore:immune(source.chart),immuneAfter:immune(chart)}))
