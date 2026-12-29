// ============================================================
// HqMarkers.ts : 本拠地の目印
// ============================================================

// A position, Team 1 target, Team 2 target. Aftermath and Metro share a map enum.
// HQ affiliation comes from the layout, not the point ID (reversed on Abbasid and Eastwood).
const hqLayouts = [
  [[-174.942, 64.81074, -26.5188], [-295.16337, 66.7635, 64.54155], [151.07037, 62.3608, -56.69695]], // Abbasid
  [[-570.7238, 53.9695, -143.9811], [-667.37688, 55.6149, -149.43272], [-542.74911, 60.6287, 37.68698]], // Aftermath
  [[-152.854, 137.613, 160.565], [-282.997, 130.816, 113.216], [256.036, 139.705, 450.086]], // Capstone
  [[-173.066, 233.0919, 0.47342], [-418.24056, 226.719, 115.3314], [332.61387, 240.308, -142.36307]], // eastwood
  [[631.53, 75.3772, 196.612], [591.97811, 69.7733, 115.90423], [899.71416, 77.1742, 151.1372]], // Iberian
  [[-117.91542, 220.7489, -2.21501], [-173.20027, 218.09357, -10.58247], [207.37691, 214.41977, 15.65355]], // Metro
  [[-1.62815, 54.94047, 290.0548], [115.72425, 49.89939, -109.04838], [-178.97905, 50.10355, 486.95095]], // Paradise
  [[45.95728, 64.90135, 164.90289], [135.72514, 65.08466, 235.95115], [-54.60521, 64.25591, -42.90897]], // Plaza
];

type HqPosition = {x:number; y:number; z:number};
let hqTargets: HqPosition[] | undefined;

function findHqTargets(): HqPosition[] | undefined {
  if (mod.IsCurrentMap(mod.Maps.Subsurface)) return hqStations;
  const a = mod.GetCapturePoint(200);
  if (!mod.IsValid(a)) return;
  const pos = mod.GetObjectPosition(a);
  for (const [[x,y,z], t1, t2] of hqLayouts) {
    if (mod.DistanceBetween(pos,mod.CreateVector(x,y,z)) <= 2)
      return [t1,t2].map(([x,y,z]) => ({x,y,z}));
  }
  return;
}

// Only Hagental uses named targets and a runtime fallback.
const hqStations = [
  { id: 998, x: -246.6, y: 64.085, z: 95.8, yaw: -Math.PI/4 },
  { id: 999, x: 269.8, y: 66.015, z: -126.4, yaw: 3*Math.PI/4 }
];

// Keep the locator short at range. Close to the mannequin, explain the ticket rule
// before the player presses Interact. Capacity is still checked on the real request.
function hqTicketHint(side: number, distance: number) {
  if (distance <= 4) {
    try {
      const gap = tickets.scoreForSide(side) - tickets.scoreForSide(3 - side);
      return gap > 0 ? "lead" : gap < 0 ? "behind" : "tie";
    } catch {}
  }
  return "locator";
}

const hqMarks = new Map<number, {player: mod.Player; side: number; icon: mod.WorldIcon; hint?: string}>();
let hqDue = 0, hqAttempts = 0;
const hqReady = new Set<number>();

function removeHqMark(id: number) {
  const m = hqMarks.get(id);
  if (!m) return;
  hqMarks.delete(id);
  try { teamHint("TOKAI_HQ_" + id, m.player); } catch {}
  try { mod.EnableWorldIconText(m.icon,false); mod.EnableWorldIconImage(m.icon,false); } catch {}
  try { mod.UnspawnObject(m.icon); } catch {}
}

function resetHqMarkers() {
  for (const id of hqMarks.keys()) removeHqMark(id);
  hqDue = hqAttempts = 0;
  hqReady.clear();
  hqTargets = undefined;
}

function tickHqMarkers(now: number) {
  if (now < hqDue) return;
  hqDue = now + .4;
  if (!hqTargets) hqTargets = findHqTargets();
  if (!hqTargets) { hqDue = now + 2; return; }
  if (hqTargets === hqStations && hqAttempts < 3) {
    hqAttempts++;
    for (const s of hqStations) {
      if (hqReady.has(s.id)) continue;
      try {
        const point = mod.GetInteractPoint(s.id);
        if (!mod.IsValid(point)) {
          if (hqAttempts === 3) console.log("[HQ20] point missing "+s.id);
          continue;
        }
        mod.EnableInteractPoint(point,true);
        const obj = mod.GetSpatialObject(s.id+3000);
        if (mod.IsValid(obj)) {
          hqReady.add(s.id);
          console.log("[HQ20] static "+s.id);
        }
      } catch { if (hqAttempts === 3) console.log("[HQ20] lookup error "+s.id); }
      if (!hqReady.has(s.id) && hqAttempts === 3) {
        try {
          const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.MannequinRotation_01,
            mod.CreateVector(s.x,s.y,s.z),mod.CreateVector(0,s.yaw,0));
          console.log("[HQ20] fallback "+s.id+" result="+raw);
        } catch { console.log("[HQ20] spawn error "+s.id); }
      }
    }
  }
  const visible = new Set<number>();
  for (const [id,life] of playerScores.lifeEntries()) {
    const p = life.player;
    try {
      if (life.held || life.death || !mod.IsPlayerValid(p) ||
          mod.GetSoldierState(p,mod.SoldierStateBool.IsAlive)!==true ||
          mod.GetSoldierState(p,mod.SoldierStateBool.IsAISoldier)!==false) continue;
      const side = initialTeam(p), s = hqTargets[side-1];
      if (!s) continue;
      const distance = mod.DistanceBetween(mod.GetObjectPosition(p),mod.CreateVector(s.x,s.y,s.z));
      if (!(distance <= 20)) continue;
      const hint = hqTicketHint(side,distance);
      let mark = hqMarks.get(id);
      if (!mark || mark.side!==side || !mod.Equals(mark.player,p)) {
        removeHqMark(id);
        const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.WorldIcon,
          mod.CreateVector(s.x,s.y+2.25,s.z),mod.CreateVector(0,0,0));
        const icon: mod.WorldIcon = typeof raw==="number" ? mod.GetWorldIcon(raw) : raw;
        mark = {player:p,side,icon};
        hqMarks.set(id,mark);
        mod.SetWorldIconOwner(icon,p);
        mod.SetWorldIconImage(icon,mod.WorldIconImages.SquadPing);
        mod.SetWorldIconColor(icon,mod.CreateVector(1,.8,.05));
        mod.EnableWorldIconImage(icon,true);
        console.log("[HQ20] marker team="+side);
      }
      if (mark.hint !== hint) {
        const label = hint === "lead" ? mod.Message(mod.stringkeys.hq_lead)
          : hint === "tie" ? mod.Message(mod.stringkeys.hq_tied)
          : hint === "behind" ? mod.Message(mod.stringkeys.hq_behind)
          : mod.Message(mod.stringkeys.hq_change_team);
        // World-space text can leave the screen precisely where E is available.
        const near = hint !== "locator";
        teamHint("TOKAI_HQ_" + id, p, near ? label : undefined, true);
        if (!near) mod.SetWorldIconText(mark.icon,label);
        mod.EnableWorldIconText(mark.icon,!near);
        mark.hint = hint;
      }
      visible.add(id);
    } catch { removeHqMark(id); }
  }
  for (const id of hqMarks.keys()) if (!visible.has(id)) removeHqMark(id);
}
