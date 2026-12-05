// Browser-independent regression checks: node tests/frontend_test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', file), 'utf8');
const load = (file, name, globals) => {
  const ctx = vm.createContext(globals);
  vm.runInContext(`${read(file)}\nthis.exported = ${name};`, ctx);
  return ctx.exported;
};

async function testStream() {
  const encoder = new TextEncoder();
  let chunks;
  const api = load('api.js', 'API', {
    TextDecoder,
    fetch: async () => ({ok: true, body: new ReadableStream({
      start(controller) { chunks.forEach(c => controller.enqueue(encoder.encode(c))); controller.close(); },
    })}),
  });
  const events = [];
  const handlers = {onDelta: s => events.push(s), onDone: s => events.push(`done:${s}`), onError: s => events.push(`error:${s}`)};
  chunks = ['data: {"delta":"你"}\r', '\n\r\ndata: {"done":true,"text":"你好"}\r\n\r\n'];
  await api.streamSpeak('/', {}, handlers);
  assert.deepEqual(events, ['你', 'done:你好']);
  events.length = 0;
  chunks = ['data: {"delta":"partial"}\n\n'];
  await assert.rejects(api.streamSpeak('/', {}, handlers), /中断/);
  chunks = ['data: {"error":"failure"}\n\ndata: {"done":true}\n\n'];
  events.length = 0;
  await api.streamSpeak('/', {}, handlers);
  assert.deepEqual(events, ['error:failure']);
}

function testKeyIsolation() {
  const store = load('store.js', 'Store', {});
  store.session = {settings:{llm_base:'https://default.example/v1/', llm_key:'secret'}, players:[{seat:1, api_base:'https://other.example'}]};
  assert.equal(store.effectiveLlm(1).key, '');
  store.session.players[0].api_base = 'https://default.example/';
  assert.equal(store.effectiveLlm(1).key, 'secret');
  store.session.players[0].api_base = '';
  assert.equal(store.effectiveLlm(1).key, 'secret');
  store.session.players[0].api_base = 'https://other.example';
  store.session.players[0].api_key = 'own';
  assert.equal(store.effectiveLlm(1).key, 'own');
}


async function testStaleMutation() {
  let finish;
  const views = {_navigation: 1};
  const api = {post: () => new Promise(resolve => finish = resolve)};
  const store = load('store.js', 'Store', {Views: views, API: api});
  store.route = 'room'; store.sessionId = 'old'; store.session = {id:'old'};
  const request = store.dealRandom();
  views._navigation = 2; store.sessionId = 'new'; store.session = {id:'new'};
  finish({id:'old'});
  await assert.rejects(request, /对局已切换/);
  assert.equal(store.session.id, 'new');
}

async function testViews() {
  const tray = {innerHTML:'', querySelectorAll: () => []}, count = {textContent:''};
  const seats = Array.from({length:9}, () => ({style:{}}));
  const handlers = {};
  const table = {clientWidth:900, clientHeight:600, querySelectorAll: s => s === '.seat' ? seats : [], addEventListener: (n, fn) => (handlers[n] ||= []).push(fn)};
  const view = {innerHTML:''}, elements = {view, table, 'deck-tray':tray, 'deck-count':count};
  let resolveRoom;
  const api = {get: url => url.includes('/sessions/') ? new Promise(resolve => resolveRoom = resolve) : Promise.resolve({sessions:[]})};
  const store = {route:'', presets:[], sessions:[], session:{}, buildFullDeck:()=>['seer','villager','villager'], remainingCards:()=>['villager'], roles:{seer:{name:'seer',color:'red'},villager:{name:'villager',color:'blue'}}};
  const document = {getElementById: id => elements[id] || {addEventListener(){}}};
  const views = load('views.js','Views',{document, Store:store, API:api, UI:{esc:x=>x, toast(){}}, location:{hash:''}, window:{addEventListener(){}}});
  views.renderDeck();
  assert.match(count.textContent, /1/);
  assert.match(tray.innerHTML, /class="deck-card used[^]*?disabled[^]*?seer/);
  assert.match(tray.innerHTML, /villager[^]*?×1/);
  assert.equal((tray.innerHTML.match(/class="deck-card/g)||[]).length, 2);
  views.positionSeats();
  assert.notEqual(seats[0].style.left, seats[8].style.left);
  assert(Number(seats[8].style.top.slice(0,-2)) < 300);
  views._bindTable(); views._selectedRole='seer';
  let dealt=0, spoke=0; views._dealTo=()=>dealt++; views._speak=()=>spoke++;
  const seat={dataset:{seat:'1'}}, button={dataset:{act:'speak'},closest:()=>seat};
  const target={closest:s => s === '.seat-menu, .seat-menu-toggle' ? {} : s === '.sm-btn' ? button : null};
  handlers.click.forEach(fn => fn({target}));
  assert.equal(dealt,0); assert.equal(spoke,1);
  const staleRoom = views.room('old');
  await views.home();
  resolveRoom({id:'old'});
  await staleRoom;
  assert.equal(store.route,'home');
  assert.notEqual(store.session.id,'old');
  assert.match(view.innerHTML,/home-hero/);
}

(async () => {
  await testStream(); testKeyIsolation(); await testStaleMutation(); await testViews();
  console.log('PASS: stream completion/error, key isolation, remaining cards, nine seats, click isolation and stale room requests');
})().catch(e => { console.error(e); process.exitCode=1; });
