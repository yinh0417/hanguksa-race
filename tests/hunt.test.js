// 몬스터 사냥 규칙 점검: node tests/hunt.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
global.window = {};
for (const f of ['config', 'rules']) (0, eval)(fs.readFileSync(path.join(__dirname, '../site/js', f + '.js'), 'utf8'));
const G = window.GAME, H = window.APP_CONFIG.hunt;

let s = { mon: { k: 'small', hp: 1 } };
assert.deepStrictEqual(G.huntHit(s, true, false), { k: 'small', pts: H.hit, kill: true, special: false });
assert.strictEqual(s.kills, 1); assert.strictEqual(s.mon, null);

s = { mon: { k: 'big', hp: H.bigHp } };
for (let i = 1; i < H.bigHp; i++) assert.strictEqual(G.huntHit(s, true, false).kill, false);
assert.deepStrictEqual(G.huntHit(s, true, false), { k: 'big', pts: H.hit * 2 + H.bigBonus, kill: true, special: true }); // 3연속째는 필살기
assert.strictEqual(s.pos, H.hit * (H.bigHp + 1) + H.bigBonus);

s = { era: 2, chief: 1, mon: { k: 'big', hp: 1 } }; G.huntHit(s, true, false); // 이긴 우두머리는 시대별로 기억해요
assert.strictEqual(s.chief, 5);
for (const f of ['small', 'big']) G.HUNT_ERAS.forEach(e => assert(fs.existsSync(path.join(__dirname, `../site/img/monsters/${e[f]}.webp`)), e[f]));
G.HUNT_ERAS.forEach(e => assert(fs.existsSync(path.join(__dirname, `../site/img/weapons/${e.w}.webp`)), e.w));
assert.strictEqual(new Set(G.HUNT_ERAS.map(e => e.big)).size, G.HUNT_ERAS.length); // 우두머리는 시대마다 달라요
s = { streak: H.specialEvery - 1, mon: { k: 'big', hp: 3 } }; // 필살기는 체력을 둘 깎아요
assert.strictEqual(G.huntHit(s, true, false).kill, false); assert.strictEqual(s.mon.hp, 1);
s = { streak: H.specialEvery - 1 }; G.huntHit(s, true, true); // 이무기에게도 2배, 팀 점수에는 들어가지 않아요
assert.strictEqual(s.dmg, 2); assert.strictEqual(G.huntScore([{ uid: 'a', team: 'blue' }], { a: s }).blue, 0);
G.huntHit(s, false, true); assert.strictEqual(s.streak, 0); assert.strictEqual(G.huntHit(s, true, true).special, false); // 틀리면 처음부터

assert.deepStrictEqual(G.huntLevel({}), { lv: 1, tier: 0, title: '새내기 탐험가', fill: 0 });
assert.strictEqual(G.huntLevel({ correct: 3 }).lv, 2); assert.strictEqual(G.huntLevel({ correct: 4 }).title, '몬스터 추적자');
assert.deepStrictEqual(G.huntLevel({ correct: 99 }), { lv: 10, tier: 4, title: '전설의 사냥꾼', fill: 1 });

s = { pos: 10, mon: { k: 'big', hp: 2 } }; // 틀리면 달아나고 점수는 그대로
G.huntHit(s, false, false);
assert.strictEqual(s.mon, null); assert.strictEqual(s.pos, 10);

s = {}; // 시대 여행: 몬스터를 잡아야 문이 열리고, 마지막 시대에는 문이 없어요
assert.strictEqual(G.huntTravel(s), false);
for (let i = 1; i < G.HUNT_ERAS.length; i++) {
  for (let k = 0; k < H.gateKills; k++) { s.mon = { k: 'small', hp: 1, id: 'dokkaebi' }; G.huntHit(s, true, false); }
  assert.strictEqual(G.huntTravel(s), true); assert.strictEqual(s.era, i); assert.strictEqual(s.gate, 0);
}
s.mon = { k: 'big', hp: 3, id: 'eoduksini' }; G.huntHit(s, true, false);
assert.deepStrictEqual(s.mon, { k: 'big', hp: 2, id: 'eoduksini' }); // 싸우는 동안 같은 몬스터
s.gate = 9; assert.strictEqual(G.huntTravel(s), false);
assert(G.HUNT_ERAS.every(e => G.era(e.scene[0]).id === e.scene[0]));

const people = n => Array.from({ length: n }, (_, i) => ({ uid: 'u' + i }));
for (const n of [0, 1, 7, 30]) { // 두 팀 인원 차이는 많아야 1명
  const v = Object.values(G.huntTeams(people(n))), b = v.filter(t => t === 'blue').length;
  assert.strictEqual(v.length, n); assert(Math.abs(2 * b - n) <= 1);
}
assert.deepStrictEqual(G.huntTeams([{ uid: 'a', team: 'blue' }, { uid: 'b' }]), { b: 'white' }); // 나중에 온 학생은 적은 팀

const P = [{ uid: 'a', team: 'blue' }, { uid: 'b', team: 'blue' }, { uid: 'c', team: 'white' }];
const S = { a: { pos: 30, correct: 3 }, b: { pos: 10, correct: 1 }, c: { pos: 40, dmg: 2, correct: 4 } };
assert.deepStrictEqual(G.huntScore(P, S), { blue: 40, white: 40 }); // 백팀 1명 20점 → 2명 몫 40점, 이무기 점수는 뺌
assert.deepStrictEqual(G.huntBoss(P, S), { max: 3 * H.bossHpPer, left: 3 * H.bossHpPer - 2 });
assert.strictEqual(G.rankSecret({ mode: 'hunt', status: 'racing', startAt: 1, endAt: 2 }, 2), false);
console.log('ok');
