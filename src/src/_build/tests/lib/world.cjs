// ============================================================
// テスト用の「ニセモノのゲーム環境」。shuffle.cjs と support.cjs が使います。
// 時計・プレイヤー・視線判定だけを真似したもので、実際のサーバーの動きは保証しません。
// 毎回同じ結果になるよう、乱数は決まった種から作ります。
// ============================================================
const ts = require("typescript");
const compiled = new Map();
function seeded(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function load(script, exportsList, extra = {}) {
  const random = seeded(extra.seed ?? 1);
  let clock = 1e6;
  const timers = [];
  let seq = 0;
  const enumP = (n) => new Proxy({}, { get: (_, k) => (typeof k === "string" ? n + "." + k : undefined) });
  const W = { players: [], vars: new Map(), matchT: 0, setTeam: (p, s) => {}, logs: [], calls: [] };
  const teams = [0, 1, 2].map((id) => ({ team: id }));
  const V = (x, y, z) => ({ x, y, z });
  const base = {
    Wait: (s) => new Promise((r) => timers.push({ t: clock + Math.max(s * 1000, 33), n: seq++, r })),
    GetMatchTimeElapsed: () => (clock - 1e6) / 1000,
    AllPlayers: () => [...W.players],
    GetAllPlayers: () => [...W.players],
    CountOf: (a) => a.length,
    ValueInArray: (a, i) => a[i],
    IsPlayerValid: (p) => !!p && W.players.includes(p),
    GetObjId: (o) => o.id,
    Equals: (a, b) => a === b,
    IsValid: (o) => o != null && !o.dead,
    GetTeam: (x) => (typeof x === "number" ? teams[x] : teams[x.side]),
    GetSquad: (p) => p.squad,
    SetTeam: (p, t) => W.setTeam(p, t.team),
    ObjectVariable: (o, n) => "o" + o.id + "/" + n,
    GlobalVariable: (n) => "g" + n,
    GetVariable: (k) => W.vars.get(k),
    SetVariable: (k, v) => W.vars.set(k, v),
    GetSoldierState: (p, s) => {
      const k = s.split(".")[1];
      if (k === "IsAISoldier") return p.ai;
      if (k === "IsAlive") return p.alive ?? false;
      if (k === "IsManDown" || k === "IsInVehicle") return !!p[k];
      if (k === "GetPosition") return p.pos;
      if (k === "EyePosition") return p.pos;
      return 0;
    },
    CreateVector: V,
    XComponentOf: (v) => v.x,
    YComponentOf: (v) => v.y,
    ZComponentOf: (v) => v.z,
    DistanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
    GetObjectPosition: (p) => p.pos ?? V(0, 0, 0),
    IsInventorySlotActive: (p) => (p.nullInv ? null : false),
    IsCurrentMap: () => false,
    ...extra.mod?.(W, teams),
  };
  const enums =
    /^(InventorySlots|SoldierState\w+|SoldierClass|RuntimeSpawn_\w+|Maps|Gadgets|UI\w+|WorldIconImages|VehicleList|VehicleState\w+|Types|stringkeys|PlayerD\w+|Resupply\w+|RaycastFilters|VoiceOver\w+|Music\w+|GameModeTicker|Factions|\w+Parameters|Weapons|Weapon\w+)$/;
  const mod = new Proxy(base, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (enums.test(k)) return enumP(k);
      return (...a) => {
        W.calls.push([k, ...a]);
        return undefined;
      };
    },
    has: () => true,
  });
  let src = script.replace(/^import .*modlib.*$/m, "const modlib:any={};").replace(/^export /gm, "");
  src += "\nreturn {" + exportsList.join(",") + "};";
  let js = compiled.get(src);
  if (!js) {
    js = ts.transpileModule("function __m(){" + src + "\n}", {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    compiled.set(src, js);
  }
  const SeededMath = Object.create(Math, { random: { value: random } });
  const FD = class extends Date {
    static now() {
      return clock;
    }
  };
  const api = new Function("mod", "console", "Date", "Math", js + "\nreturn __m()")(
    mod,
    { log: (s) => W.logs.push(s) },
    FD,
    SeededMath,
  );
  async function advance(sec, onTick) {
    const end = clock + sec * 1000;
    for (;;) {
      for (let i = 0; i < 30; i++) await null;
      timers.sort((a, b) => a.t - b.t || a.n - b.n);
      if (clock >= end) break;
      clock += 33;
      onTick?.((clock - 1e6) / 1000);
      while (timers.length && timers[0].t <= clock) {
        timers.shift().r();
        for (let i = 0; i < 30; i++) await null;
      }
    }
  }
  return { api, W, mod, random, advance, now: () => clock, V };
}
module.exports = { load, seeded };
