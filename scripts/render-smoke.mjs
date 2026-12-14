import assert from 'node:assert/strict'
import fs from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { newGame, storageKey } from '../src/storage.js'
import { makeMonster } from '../src/game.js'
import { balanceVersion } from '../src/balanceRules.js'

// Vite 변환 + React 서버 렌더링 검사입니다. 브라우저 조작/실제 플레이 검증이 아닙니다.
const { dex } = JSON.parse(fs.readFileSync('reports/balance-current.json','utf8'))
const data = new Map([['dice-wild-srd-catalog-v1',JSON.stringify({savedAt:Date.now(),balanceVersion,dex})]])
globalThis.localStorage={getItem:key=>data.get(key)??null}
const server=await createServer({server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'})
let count=0
try {
  const {default:App}=await server.ssrLoadModule('/src/App.jsx')
  const {default:Management}=await server.ssrLoadModule('/src/MonsterManagement.jsx')
  const {default:Dex}=await server.ssrLoadModule('/src/MonsterDex.jsx')
  const {default:Classic}=await server.ssrLoadModule('/src/Classic.jsx')
  const {default:RegionPicker}=await server.ssrLoadModule('/src/RegionPicker.jsx')
  const render=(Component,props={})=>renderToStaticMarkup(React.createElement(Component,props))
  const starter = render(App)
  assert.match(starter, /<h1>첫 동료를 선택하세요<\/h1>/)
  assert.match(starter, /동료 선택 → 모험 시작 → 야생 탐험/)
  assert.doesNotMatch(starter, /class="hero"/)
  count++
  const team=Array.from({length:7},(_,i)=>makeMonster(dex.goblin,3,`test-${i}`))
  const game={...newGame(),starter:'goblin',team,party:team.slice(0,6).map(m=>m.uid),active:team[0].uid,seen:['goblin']}
  data.set(storageKey,JSON.stringify(game))
  const adventure = render(App)
  assert.match(adventure, /등장 몬스터 정보/)
  assert.match(adventure, /aria-keyshortcuts="1"/)
  assert.match(adventure, /aria-keyshortcuts="6"/)
  assert.doesNotMatch(adventure, /class="panel (?:play-guide|catalog-status|weather-panel)"/)
  assert.match(adventure, /id="weather-region"/)
  assert.doesNotMatch(adventure, /class="hero"/)
  count++
  game.battle={gymIndex:null,bossId:null,stage:0,turn:0,foe:makeMonster(dex.orc,3,'foe'),phase:'switch',log:['test']}
  game.team[0].hp=0;data.set(storageKey,JSON.stringify(game))
  const forced = render(App)
  assert.match(forced,/강제 교체는 턴을 소비하지 않습니다/)
  assert.match(forced,/Lv\. 3 · HP /)
  count++
  game.battle.phase=null;game.team[0].hp=10
  game.team[0].pp=Object.fromEntries(dex.goblin.moves.map(m=>[m.id,0]));data.set(storageKey,JSON.stringify(game))
  const combat=render(App)
  assert.match(combat,/기본 공격 사용 가능/)
  assert.match(combat,/id="weather-region"[^>]*disabled/)
  assert.match(combat, /layout-with-log/)
  assert.match(combat, /<aside class="panel battle-sidebar"/)
  count++
  game.battle = { ...game.battle, result: 'captured', ended: true, log: ['포획 성공'] }
  data.set(storageKey, JSON.stringify(game))
  assert.match(render(App), /class="capture-badge"/)
  count++
  const regionPicker=render(RegionPicker,{current:'forest',badges:0,onChoose:()=>{},onClose:()=>{}})
  assert.equal((regionPicker.match(/class="region-option"/g)||[]).length,6)
  assert.equal((regionPicker.match(/class="region-option" disabled/g)||[]).length,4)
  assert.match(regionPicker,/data-region="snow"[^>]+snow\.png/)
  assert.match(regionPicker,/data-region="ruins"[^>]+ruins\.jpg/)
  assert.match(regionPicker,/class="region-weather"/)
  assert.match(regionPicker,/Open-Meteo/)
  assert.doesNotMatch(regionPicker,/등장 확률에 영향 없음/)
  count++
  const managed=render(Management,{game,dex,setGame:()=>{},onSelect:()=>{}})
  assert.match(managed,/보관함/);assert.match(managed,/방생…/);assert.match(managed,/Goblin/);count++
  assert.doesNotMatch(managed,/원본: /)
  const dexScreen = render(Dex,{dex,seen:['goblin'],starter:'goblin',registered:[],bossClears:[],owned:team})
  assert.match(dexScreen,/수집률/)
  assert.match(dexScreen,/id="dex-ownership"/)
  assert.match(dexScreen,/현재 보유한 종/)
  assert.match(dexScreen,/현재 미보유한 종/)
  assert.doesNotMatch(dexScreen,/원본: |원본 기록: /)
  count++
  assert.equal((render(Classic).match(/class="classic-die"/g)||[]).length,10);count++
  data.set(storageKey,'{broken')
  assert.match(render(App),/저장 데이터 보호 중/);count++
  console.log(`PASS: ${count} React server-render scenarios (not browser E2E)`)
} finally { await server.close() }
