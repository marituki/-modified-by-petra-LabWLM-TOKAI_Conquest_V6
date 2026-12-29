// ============================================================
// 分隊支援のテスト。要請のメニューから着弾・片付けまでを通しで動かします。
// Config.ts の数字を変えても失敗しないよう、テストでは決まった数字に置き換えます。
// ============================================================
const assert = require("node:assert/strict");
const { load } = require("./lib/world.cjs");
function tune(api) {
  Object.assign(api.SUPPLY, { delay: 6, fall: 3, height: 60, life: 90, radius: 6, cooldown: 20 });
  Object.assign(api.APC, {
    delay: 8,
    types: ["Marauder", "Vector", "Flyer60"].map((x) => "VehicleList." + x),
    lift: 3,
    perTeam: 2,
    verifySeconds: 2,
  });
  Object.assign(api.JB2, {
    delay: 10,
    damage: 300,
    edgeDamage: 40,
    vehicleDamage: 1500,
    vehicleEdgeDamage: 300,
    core: 10,
    radius: 25,
    flight: 4,
    distance: 350,
    height: 250,
  });
  Object.assign(api.ART, { delay: 12, spacing: 1, ring: 11.25, range: 5 });
  api.slPrices.splice(0, 5, 5000, 1500, 1000, 3500, 10000);
}
const E = [
  "slTick",
  "slAimStart",
  "slStop",
  "slButton",
  "slFireStart",
  "OnRayCastHit",
  "OnRayCastMissed",
  "OnVehicleDestroyed",
  "squadScores",
  "playerScores",
  "mixSeen",
  "slOps",
  "slReset",
  "JB2",
  "APC",
  "SUPPLY",
  "slPrices",
  "supplyCrates",
  "apcJobs",
  "dropFxLive",
  "artTrash",
  "jb2Amount",
  "slBusy",
  "ART",
  "OnPlayerInteract",
];
let script, strings;
function world({ roof = 0, types = ["Marauder"], subsurface = false, noVehicles = false } = {}) {
  let nid = 1000;
  const objs = new Map(),
    widgets = new Map(),
    vehicles = [],
    rays = [];
  const s = load(script, E, {
    mod: (W, teams) => ({
      HasEquipment: () => true,
      IsInventorySlotActive: (p, k) => k.endsWith("GadgetTwo"),
      IsSquadLeader: (p) => !!p.leader,
      GetSquadName: (q) => q.name,
      IsType: () => false,
      IsCurrentMap: (m) => subsurface && m === "Maps.Subsurface",
      Normalize: (v) => {
        const n = Math.hypot(v.x, v.y, v.z);
        return { x: v.x / n, y: v.y / n, z: v.z / n };
      },
      Add: (a, b) => (typeof a === "number" ? a + b : { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
      Multiply: (a, b) => ({ x: a.x * b, y: a.y * b, z: a.z * b }),
      GetSoldierState: (p, k) => {
        k = k.split(".")[1];
        return k === "IsAISoldier"
          ? p.ai
          : k === "IsAlive"
            ? p.alive
            : k === "IsManDown"
              ? !!p.down
              : k === "IsInVehicle"
                ? !!p.veh
                : k === "GetPosition"
                  ? p.pos
                  : k === "EyePosition"
                    ? { ...p.pos, y: p.pos.y + 1.7 }
                    : k === "GetFacingDirection"
                      ? p.aim
                      : 100;
      },
      HasUIWidgetWithName: (n) => widgets.has(n),
      FindUIWidgetWithName: (n) => {
        if (!widgets.has(n)) throw Error("no widget " + n);
        return widgets.get(n);
      },
      DeleteUIWidget: (w) => widgets.delete(w.name),
      GetUIWidgetName: (w) => w.name,
      AddUIContainer: (n) => widgets.set(n, { name: n }),
      AddUIText: (n, ...a) => widgets.set(n, { name: n, msg: a.find((x) => x?.msg) }),
      AddUIButton: (n) => widgets.set(n, { name: n, on: true }),
      SetUIButtonEnabled: (w, b) => (w.on = b),
      SetUITextLabel: (w, m) => (w.msg = m),
      GetUIWidgetVisible: () => true,
      GetUIWidgetPosition: () => ({ x: 0, y: 0, z: 0 }),
      GetUIRoot: () => ({}),
      Message: (k, ...a) => {
        const key = String(k).replace("stringkeys.", "");
        assert(key in strings, "missing string " + key);
        assert.equal((strings[key].match(/\{\}/g) || []).length, a.length, "args " + key);
        W.msgs.push(key);
        return { msg: key, a };
      },
      SpawnObject: (p, pos) => {
        const o = { id: nid++, prefab: p.split(".")[1], pos };
        objs.set(o.id, o);
        return o;
      },
      GetVFX: (i) => objs.get(i),
      UnspawnObject: (o) => {
        assert(objs.delete(o.id), "double free " + o.prefab);
      },
      MoveVFX: (o, p) => {
        o.pos = p;
        o.moved = (o.moved || 0) + 1;
      },
      CreateTransform: (p) => ({ p }),
      SetObjectTransform: (o, t) => {
        o.pos = t.p;
        o.moved = (o.moved || 0) + 1;
      },
      SetWorldIconOwner: (o, t) => (o.owner = t.team),
      SetVehicleSpawnerVehicleType: (o, t) => (o.vt = t.split(".")[1]),
      SetVehicleSpawnerAutoSpawn: (o, b) => (o.auto = b),
      ForceVehicleSpawnerSpawn: (o) => {
        if (!noVehicles && types.includes(o.vt)) {
          vehicles.push({ id: nid++, vt: o.vt, pos: o.pos, team: 0, crew: [] });
        }
      },
      GetAllVehicles: () => [...vehicles],
      GetVehicleState: (v) => v.pos,
      GetVehicleTeam: (v) => teams[v.team],
      GetAllPlayersInVehicle: (v) => v.crew,
      RayCast: (p, a, b) => rays.push({ p, a, b }),
      DealDamage: (t, n, g) => W.dmg.push({ t, n, g }),
      SetInventoryMagazineAmmo: (p) => W.ammo.add(p.id),
      EventDeathTypeCompare: () => false,
    }),
  });
  const { W, api } = s;
  tune(api);
  W.msgs = [];
  W.dmg = [];
  W.ammo = new Set();
  W.vars.set("g20", true);
  const sq = { name: "Alpha" };
  const add = (id, side, x, z, o = {}) => {
    const p = {
      id,
      side,
      ai: false,
      alive: true,
      pos: { x, y: 0, z },
      squad: o.squad ?? { name: "S" + id },
      aim: { x: 1, y: -0.02, z: 0 },
      ...o,
    };
    W.players.push(p);
    const life = { player: p, held: false };
    api.playerScores.beginLife(id, life);
    api.mixSeen.set(id, { p, ai: p.ai, slot: -1 });
    W.vars.set("o" + id + "/29", true);
    api.squadScores.squadOwners.set(id, p);
    return p;
  };
  const L = add(1, 1, 0, 0, { leader: true, squad: sq });
  api.squadScores.setRoundActive(true);
  api.squadScores.squadOwners.set(1, L);
  api.squadScores.members.set(1, "1/Alpha");
  api.squadScores.wallet("1/Alpha", true).points = 50000;
  const tick = (t) => {
    const rs = rays.splice(0);
    for (const r of rs) {
      const d = { x: r.b.x - r.a.x, y: r.b.y - r.a.y, z: r.b.z - r.a.z };
      const hitY = roof && r.a.y > roof && r.b.y < roof && d.x === 0 ? roof : 0;
      if (r.a.y >= hitY && r.b.y < hitY) {
        const k = (hitY - r.a.y) / d.y;
        api.OnRayCastHit(r.p, { x: r.a.x + d.x * k, y: hitY, z: r.a.z + d.z * k }, {});
      } else api.OnRayCastMissed(r.p);
    }
    api.squadScores.tick(t);
    api.slTick(t);
  };
  const order = async (c) => {
    api.slAimStart(L);
    api.slStop(L, true);
    const o = api.slOps.get(1);
    const m = o?.menu;
    assert(m, "menu");
    const b = widgets.get(m + "_" + c);
    assert(b);
    W.enabled = b.on;
    api.slButton(L, b, "UIButtonEvent.ButtonUp");
    await s.advance(1, tick);
    const p0 = api.squadScores.balance("1/Alpha");
    api.slFireStart(L);
    api.slStop(L, false);
    await s.advance(0.3, tick);
    return p0 - api.squadScores.balance("1/Alpha");
  };
  const names = () => {
    const c = {};
    for (const o of objs.values()) c[o.prefab] = (c[o.prefab] || 0) + 1;
    return c;
  };
  return {
    ...s,
    api,
    W,
    L,
    add,
    tick,
    order,
    objs,
    vehicles,
    names,
    widgets,
    bal: () => api.squadScores.balance("1/Alpha"),
  };
}
const T = {
  async "JB-2: 敵のみ、距離減衰、範囲外0、車両"() {
    const w = world();
    const X = 85; // 1.7/0.02
    await w.advance(1.2, w.tick);
    const near = w.add(2, 2, X + 5, 0),
      mid = w.add(3, 2, X + 18, 0),
      out = w.add(4, 2, X + 30, 0),
      ally = w.add(5, 1, X, 0),
      bot = w.add(6, 2, X, 3, { ai: true }),
      dead = w.add(7, 2, X, 0, { alive: false }),
      inv = w.add(8, 2, X, 0, { veh: 1 });
    const ev = { id: 900, pos: { x: X, y: 0, z: 0 }, team: 2, crew: [inv] },
      av = { id: 901, pos: { x: X, y: 0, z: 0 }, team: 1, crew: [] },
      stolen = { id: 902, pos: { x: X, y: 0, z: 0 }, team: 2, crew: [ally] };
    w.vehicles.push(ev, av, stolen);
    assert.equal(await w.order(4), 10000);
    await w.advance(6.5, w.tick);
    assert.equal(w.W.dmg.length, 0);
    const trail = [...w.objs.values()].find((o) => o.prefab.includes("Launch_SmokeTrail"));
    assert(trail?.moved > 3, "rocket moves");
    const icon = [...w.objs.values()].find((o) => o.prefab === "WorldIcon");
    assert.equal(icon.owner, 1);
    await w.advance(4, w.tick);
    const D = new Map(w.W.dmg.map((d) => [d.t.id, d]));
    assert.deepEqual(
      [...D.keys()].sort((a, b) => a - b),
      [2, 3, 6, 900],
    );
    assert.equal(D.get(2).n, 300);
    assert(D.get(3).n > 40 && D.get(3).n < 300);
    assert.equal(D.get(2).g, w.L);
    assert.equal(D.get(900).n, 1500);
    assert(!w.W.calls.some((c) => c[0] === "ApplyAreaImpulseAndDamage"));
    await w.advance(20, w.tick);
    assert.deepEqual(w.names(), {});
  },
  async "JB-2: 威力と範囲の変更が効く"() {
    const w = world();
    Object.assign(w.api.JB2, { radius: 60, core: 20, damage: 77, edgeDamage: 10 });
    await w.advance(1.2, w.tick);
    w.add(2, 2, 85 + 15, 0);
    w.add(3, 2, 85 + 55, 0);
    w.add(4, 2, 85 + 61, 0);
    await w.order(4);
    await w.advance(11, w.tick);
    assert.equal(w.W.dmg.length, 2);
    assert.equal(w.W.dmg[0].n, 77);
    assert(w.W.dmg[1].n >= 10 && w.W.dmg[1].n < 25);
  },
  async "JB-2: 呼んだ人が陣営を移っても旧自軍は無傷"() {
    const w = world();
    await w.advance(1.2, w.tick);
    const a = w.add(5, 1, 85, 0),
      e = w.add(6, 2, 85, 0);
    await w.order(4);
    w.L.side = 2;
    await w.advance(11, w.tick);
    assert(!w.W.dmg.some((d) => d.t === a));
    assert(w.W.dmg.filter((d) => d.t === e).every((d) => d.g === undefined));
  },
  async "弾薬補給: 味方のみ、再補給間隔、消滅"() {
    const w = world();
    await w.advance(1.2, w.tick);
    w.add(2, 1, 85 + 3, 0);
    w.add(3, 2, 85, 0);
    w.add(4, 1, 85 + 20, 0);
    assert.equal(await w.order(2), 1000);
    await w.advance(3.5, w.tick);
    const c = [...w.objs.values()].find((o) => o.prefab === "CrateAmmo_01");
    assert(c.pos.y > 1, "falling");
    await w.advance(4, w.tick);
    assert.deepEqual([...w.W.ammo], [2]);
    assert.equal(w.api.supplyCrates.size, 1);
    w.W.ammo.clear();
    await w.advance(10, w.tick);
    assert.equal(w.W.ammo.size, 0);
    await w.advance(12, w.tick);
    assert.deepEqual([...w.W.ammo], [2]);
    await w.advance(70, w.tick);
    assert.equal(w.api.supplyCrates.size, 0);
    assert.deepEqual(w.names(), {});
  },
  async "弾薬補給: 屋内でも届く"() {
    const w = world({ roof: 10 });
    await w.advance(1.2, w.tick);
    w.add(2, 1, 85, 0);
    await w.order(2);
    await w.advance(8, w.tick);
    assert.deepEqual([...w.W.ammo], [2]);
    assert.equal([...w.api.supplyCrates][0].at[1], 0);
  },
  async "輸送車: 1台だけ出る、撃破で片付く"() {
    const w = world();
    await w.advance(1.2, w.tick);
    assert.equal(await w.order(3), 3500);
    await w.advance(14, w.tick);
    assert.equal(w.vehicles.length, 1);
    assert.equal(w.vehicles[0].vt, "Marauder");
    assert.equal(w.bal(), 46500);
    assert.equal([...w.objs.values()].find((o) => o.prefab === "VehicleSpawner").auto, false);
    const v = w.vehicles.pop();
    w.api.OnVehicleDestroyed(v);
    await w.advance(1, w.tick);
    assert.equal(w.api.apcJobs.size, 0);
    assert.deepEqual(w.names(), {});
  },
  async "輸送車: 出せない車種なら次の車種"() {
    const w = world({ types: ["Flyer60"] });
    await w.advance(1.2, w.tick);
    await w.order(3);
    await w.advance(16, w.tick);
    assert.equal(w.vehicles[0].vt, "Flyer60");
    assert.equal(w.vehicles.length, 1);
    assert.equal(w.bal(), 46500);
  },
  async "輸送車: 全車種だめなら返金"() {
    const w = world({ noVehicles: true });
    await w.advance(1.2, w.tick);
    await w.order(3);
    await w.advance(20, w.tick);
    assert.equal(w.bal(), 50000);
    assert(w.W.msgs.includes("sr_apc_failed"));
    assert.deepEqual(w.names(), {});
  },
  async "輸送車: 屋根の下なら即返金"() {
    const w = world({ roof: 10 });
    await w.advance(1.2, w.tick);
    await w.order(3);
    await w.advance(2, w.tick);
    assert.equal(w.bal(), 50000);
    assert(w.W.msgs.includes("sr_apc_roof"));
  },
  async "輸送車: 1陣営2台まで"() {
    const w = world();
    await w.advance(1.2, w.tick);
    for (let i = 0; i < 2; i++) {
      await w.order(3);
      await w.advance(14, w.tick);
      w.vehicles.at(-1).pos = { x: 500 + i * 50, y: 0, z: 0 };
    }
    assert.equal(await w.order(3), 0);
    assert(w.W.msgs.includes("sr_apc_limit"));
    assert.equal(w.vehicles.length, 2);
  },
  async "地下マップ: 補給以外は禁止"() {
    for (const c of [0, 1, 3, 4]) {
      const w = world({ subsurface: true });
      await w.advance(1.2, w.tick);
      assert.equal(await w.order(c), 0, "c" + c);
      assert.equal(w.W.enabled, false);
    }
    const w = world({ subsurface: true });
    await w.advance(1.2, w.tick);
    assert.equal(await w.order(2), 1000);
  },
  async ポイント不足なら使えない() {
    const w = world();
    w.api.squadScores.wallet("1/Alpha").points = 9999;
    await w.advance(1.2, w.tick);
    w.api.slAimStart(w.L);
    w.api.slStop(w.L, true);
    const o = w.api.slOps.get(1);
    const m = o.menu;
    assert.equal(w.widgets.get(m + "_4").on, false);
    assert.equal(w.widgets.get(m + "_3").on, true);
  },
  async 既存の砲撃と煙幕() {
    const w = world();
    await w.advance(1.2, w.tick);
    assert.equal(await w.order(0), 5000);
    await w.advance(22, w.tick);
    assert.equal(w.W.calls.filter((c) => c[0] === "ApplyAreaImpulseAndDamage").length, 8);
    assert.equal(await w.order(1), 1500);
    await w.advance(10, w.tick);
    assert(w.names().FX_Gadget_SmokeBarrage_Cluster_Det === 5);
  },
  async 試合終了で全部片付く() {
    const w = world();
    await w.advance(1.2, w.tick);
    await w.order(2);
    await w.advance(8, w.tick);
    await w.order(4);
    await w.advance(7, w.tick);
    w.api.slReset();
    for (let i = 0; i < 3; i++);
    assert.deepEqual(w.names(), {});
    await w.advance(1);
  },
};
module.exports = async (input) => {
  ({ script, strings } = input);
  for (const [name, run] of Object.entries(T)) {
    try {
      await run();
    } catch (e) {
      e.message = name + ": " + e.message;
      throw e;
    }
  }
  console.log("  分隊支援 " + Object.keys(T).length + " 件");
};
