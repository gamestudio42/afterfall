import { useState, type ReactElement } from "react";
import { BALANCE, BUILDING_FUNCTIONS, BUILDING_TYPES, STRUCTURES, bagTotal, type BuildingFunction } from "@afterfall/content";
import { type Entity, type Simulation, type Stance } from "@afterfall/core";
import { useFrame, useGame, useT } from "../app/hooks";
import { PORTRAIT_LAYOUT, useMedia } from "../app/media";
import { useUi } from "../app/store";
import { Bag, Meter, Row } from "./common";
import { Worksite } from "./Worksite";

export function SidePanel() {
  useFrame();
  const t = useT();
  const game = useGame();
  const sim = game.sim!;
  const units = useUi((s) => s.selectedUnits);
  const building = useUi((s) => s.selectedBuilding);
  const structure = useUi((s) => s.selectedStructure);
  const portrait = useMedia(PORTRAIT_LAYOUT);
  const selectionKey = `${units.join(",")}|${building}|${structure}`;
  const [openFor, setOpenFor] = useState<string | null>(null);
  // A new selection starts collapsed, so reading it is a choice and the map stays up.
  const open = openFor === selectionKey;
  let body: ReactElement | null = null;
  if (units.length > 0) body = <UnitsPanel sim={sim} ids={units} />;
  else if (structure >= 0 && sim.state.entities.has(structure)) body = <StructurePanel sim={sim} id={structure} />;
  else if (building >= 0) body = <BuildingPanel sim={sim} index={building} />;
  if (!body) return null;
  if (portrait && !open) {
    return (
      <button className="panel-tab" data-testid="open-panel" onClick={() => setOpenFor(selectionKey)}>
        {t("panel.open")}
      </button>
    );
  }
  return (
    <aside className="side-panel" data-testid="side-panel">
      {portrait && (
        <button className="chip panel-close" data-testid="close-panel" onClick={() => setOpenFor(null)}>
          {t("panel.close")}
        </button>
      )}
      {body}
    </aside>
  );
}

function dangerLevel(sim: Simulation, index: number): string {
  const b = sim.state.buildings[index];
  if (!b.explored) return "unknown";
  if (b.hiddenInfected === 0) return "none";
  if (b.hiddenInfected <= 2) return "low";
  if (b.hiddenInfected <= 5) return "medium";
  return "high";
}

function BuildingPanel({ sim, index }: { sim: Simulation; index: number }) {
  const t = useT();
  const game = useGame();
  const units = useUi((s) => s.selectedUnits);
  const def = sim.city.buildings[index];
  const st = sim.state.buildings[index];
  const area = Math.round(def.area);
  const searched = st.searchTotal > 0 ? Math.round((st.searchProgress / st.searchTotal) * 100) : 100;
  const task = st.task >= 0 ? sim.state.tasks.get(st.task) : undefined;
  const repair = [...sim.state.tasks.values()].find((x) => x.type === "repair" && x.building === index);
  const noBase = sim.state.hq < 0;
  const danger = dangerLevel(sim, index);
  const fns = BUILDING_TYPES[def.type].adaptations.filter((f) => f !== "none" && f !== "hq") as BuildingFunction[];
  const totals = sim.totals();
  return (
    <>
      <div className="panel-head">
        <i className="swatch" style={{ background: `#${BUILDING_TYPES[def.type].color.toString(16).padStart(6, "0")}` }} />
        <div>
          <h3 data-testid="panel-title">{t(`building.${def.type}`)}</h3>
          <small className="muted">
            {t(`fn.${st.fn}`)} · {t("panel.floors", { n: def.floors })} · {t("panel.area", { n: area })}
          </small>
        </div>
      </div>
      {st.cache && <p className="note good">{t("panel.cache")}</p>}
      {noBase && (
        <div className="panel-section">
          <p className="muted small">{t("banner.chooseBaseHint")}</p>
          <button className="primary wide" data-testid="set-base" onClick={() => game.command({ type: "setBase", building: index })}>
            {t("panel.setBase")}
          </button>
        </div>
      )}
      {st.fn !== "none" && (
        <div className="panel-section">
          <Row label={t("panel.condition")}>
            {Math.round(st.hp)}/{st.maxHp}
          </Row>
          <Meter value={st.hp} max={st.maxHp} color={st.hp / st.maxHp > 0.5 ? "#5fd36b" : "#e0503c"} />
          {st.beds > 0 && (
            <Row label={t("panel.beds")}>
              {st.occupants.length}/{st.beds}
            </Row>
          )}
          {st.storageCapacity > 0 && (
            <>
              <Row label={t("panel.stock")}>
                {Math.floor(bagTotal(st.storage))}/{st.storageCapacity}
              </Row>
              <Bag bag={st.storage} />
            </>
          )}
          {repair && (
            <>
              <h4>{t("panel.repairing")}</h4>
              <Worksite sim={sim} task={repair} />
            </>
          )}
        </div>
      )}
      {st.fn === "lab" && st.hp > 0 && (
        <div className="panel-section">
          <h4>{t("cure.title")}</h4>
          {sim.state.research.cure.started ? (
            <p className="muted small" data-testid="lab-cure-status">
              {sim.cureLab()
                ? t("cure.progress", {
                    n: sim.state.research.cure.progress,
                    total: BALANCE.research.cureDawns,
                  })
                : t("cure.stalled")}
            </p>
          ) : (
            <>
              <p className="muted small">{t("cure.hint")}</p>
              <button
                className="wide primary"
                data-testid="lab-start-cure"
                disabled={
                  !sim.hasTech("cure") ||
                  sim.state.research.points < BALANCE.research.cureResearch ||
                  totals.medicine < BALANCE.research.cureMedicine
                }
                onClick={() => game.command({ type: "startCure" })}
              >
                {t("cure.start", {
                  medicine: BALANCE.research.cureMedicine,
                  research: BALANCE.research.cureResearch,
                })}
              </button>
            </>
          )}
        </div>
      )}
      {st.fn === "none" && !noBase && (
        <div className="panel-section">
          <Row label={t("panel.searched")}>{st.explored ? `${searched}%` : "—"}</Row>
          <Meter value={searched} color="#d8b25a" />
          <Row label={t("panel.danger")}>
            <span className={`danger-${danger}`}>{t(`panel.danger.${danger}`)}</span>
          </Row>
          <h4>{t("panel.loot")}</h4>
          {st.explored ? (
            <Bag bag={st.remainingLoot} empty={<p className="muted small">{t("panel.depleted")}</p>} />
          ) : (
            <p className="muted small">{t("panel.lootUnknown")}</p>
          )}
          {units.length > 0 && searched < 100 ? (
            <button
              className="primary wide"
              data-testid="scavenge"
              onClick={() => game.command({ type: "scavenge", units, building: index })}
            >
              {t("panel.scavenge")}
            </button>
          ) : (
            searched < 100 && <p className="muted small">{t("panel.scavengeHint")}</p>
          )}
        </div>
      )}
      {st.fn === "none" && !noBase && (
        <div className="panel-section">
          <h4>{t("panel.convert")}</h4>
          {task ? (
            <>
              <p>{t("panel.converting", { fn: t(`fn.${task.convertTo}`) })}</p>
              <Worksite sim={sim} task={task} />
              <button className="wide" onClick={() => game.command({ type: "cancelTask", task: task.id })}>
                {t("panel.cancel")}
              </button>
            </>
          ) : st.hiddenInfected > 0 || !st.explored ? (
            <p className="muted small">{t("panel.convertNeedsClear")}</p>
          ) : (
            <div className="convert-list">
              {fns.map((fn) => {
                const cost = BUILDING_FUNCTIONS[fn].cost;
                const ok = Object.entries(cost).every(([r, v]) => totals[r as keyof typeof totals] >= (v ?? 0));
                return (
                  <button
                    key={fn}
                    className="convert"
                    disabled={!ok}
                    data-testid={`convert-${fn}`}
                    onClick={() => game.command({ type: "convert", building: index, fn })}
                  >
                    <strong>{t(`fn.${fn}`)}</strong>
                    <small>{t(`fn.desc.${fn}`)}</small>
                    <Bag bag={cost} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function activityLabel(t: ReturnType<typeof useT>, sim: Simulation, e: Entity): string {
  const a = e.survivor!.activity;
  if (a.type === "task") {
    const task = sim.state.tasks.get(a.task);
    return `${t("activity.task")} · ${task ? t(`task.${task.type}`) : ""}`;
  }
  if (a.type === "scavenge") return `${t("activity.scavenge")} · ${t(`building.${sim.city.buildings[a.building].type}`)}`;
  return t(`activity.${a.type}`);
}

function UnitsPanel({ sim, ids }: { sim: Simulation; ids: number[] }) {
  const t = useT();
  const game = useGame();
  const set = useUi((s) => s.set);
  const units = ids.map((id) => sim.state.entities.get(id)).filter((e): e is Entity => !!e?.survivor && (e.health?.hp ?? 0) > 0);
  if (units.length === 0) return null;
  const wounded = units.filter((e) => e.health!.hp < e.health!.max).length;
  const infected = units.filter((e) => e.survivor!.infected).length;
  const hungry = units.filter((e) => e.survivor!.hunger > 0).length;
  const manual = units.filter((e) => e.survivor!.manual).length;
  const stance = units[0].survivor!.stance;
  const setStance = (s: Stance) => game.command({ type: "setStance", units: ids, stance: s });
  return (
    <>
      <div className="panel-head">
        <div>
          <h3 data-testid="panel-title">{units.length === 1 ? units[0].survivor!.name : t("panel.selected", { n: units.length })}</h3>
        </div>
      </div>
      {units.length > 1 && (
        <p className="community-summary" data-testid="community-summary">
          {t("community.summary", { wounded, infected, hungry })}
        </p>
      )}
      {units.length === 1 ? (
        <SurvivorDetail sim={sim} e={units[0]} />
      ) : (
        <div className="unit-list">
          {units.map((e) => (
            <button key={e.id} className="unit-row" data-testid={`survivor-${e.id}`} onClick={() => set({ selectedUnits: [e.id] })}>
              <strong>{e.survivor!.name}</strong>
              <span className="unit-health">
                {Math.round(e.health!.hp)}/{e.health!.max}
              </span>
              <Meter value={e.health!.hp} max={e.health!.max} color={e.health!.hp / e.health!.max > 0.6 ? "#5fd36b" : "#e0503c"} />
              <small className="unit-conditions">
                {e.survivor!.infected && <span className="warn">{t("community.infected", { n: Math.round(e.survivor!.infection) })}</span>}
                {e.health!.hp < e.health!.max && <span>{t("community.wounded")}</span>}
                {e.survivor!.hunger > 0 && <span className="warn">{t("community.hungry")}</span>}
                <span>{t(e.survivor!.manual ? "panel.manual" : "panel.automatic")}</span>
              </small>
              <small className="muted">{activityLabel(t, sim, e)}</small>
            </button>
          ))}
        </div>
      )}
      {manual > 0 && (
        <p className="note small" data-testid="manual-care-hint">
          {t("community.manualHint", { n: manual })}
        </p>
      )}
      <div className="panel-section">
        <Row label={t("panel.stance")}>
          <span className="chips">
            {(["aggressive", "defensive", "passive"] as Stance[]).map((s) => (
              <button key={s} className={stance === s ? "chip active" : "chip"} onClick={() => setStance(s)}>
                {t(`stance.${s}`)}
              </button>
            ))}
          </span>
        </Row>
        <div className="button-grid">
          <button onClick={() => game.command({ type: "returnToBase", units: ids })} data-testid="return-base">
            {t("panel.returnBase")} <kbd>H</kbd>
          </button>
          <button onClick={() => game.command({ type: "stop", units: ids })}>{t("panel.stop")}</button>
          <button onClick={() => game.command({ type: "setAuto", units: ids })} data-testid="auto-work">
            {t("panel.auto")}
          </button>
          <button
            onClick={() => {
              const used = new Set(sim.state.squads.map((s) => s.name));
              const n = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((k) => !used.has(String(k))) ?? 9;
              game.command({ type: "createSquad", units: ids, name: String(n) });
            }}
          >
            {t("panel.createSquad")}
          </button>
        </div>
      </div>
    </>
  );
}

function SurvivorDetail({ sim, e }: { sim: Simulation; e: Entity }) {
  const t = useT();
  const game = useGame();
  const s = e.survivor!;
  const h = e.health!;
  // Identity colours match this survivor on the map; cached by the renderer.
  const portrait = game.renderer.survivorPortrait(e.id);
  return (
    <div className="panel-section">
      <div className="button-grid survivor-navigation">
        <button data-testid="focus-survivor" onClick={() => game.focusSelection()}>
          {t("community.focus")}
        </button>
        <button data-testid="back-community" onClick={() => game.selectSurvivors()}>
          {t("community.all")}
        </button>
      </div>
      <div className="survivor-identity">
        {portrait && <img className="portrait" src={portrait} alt={s.name} data-testid="portrait" width={88} height={88} />}
        <div className="survivor-duty">
          <p className="activity">{activityLabel(t, sim, e)}</p>
          <span className="identity-mode">{t(s.manual ? "panel.manual" : "panel.automatic")}</span>
          {(s.inside >= 0 || s.mounted >= 0) && (
            <p className="muted small" data-testid="survivor-location">
              {s.mounted >= 0 ? t("community.onTower") : t("community.inside", { type: sim.city.buildings[s.inside].type })}
            </p>
          )}
        </div>
      </div>
      <Row label={t("panel.health")}>{t("panel.hp", { hp: Math.round(h.hp), max: h.max })}</Row>
      <Meter value={h.hp} max={h.max} color={h.hp > 60 ? "#5fd36b" : h.hp > 30 ? "#f0c040" : "#e0503c"} />
      <Row label={t("panel.morale")}>{Math.round(s.morale)}</Row>
      <Meter value={s.morale} color="#6fb4ff" />
      <Row label={t("panel.fatigue")}>{Math.round(s.fatigue)}</Row>
      <Meter value={s.fatigue} color="#b58cff" />
      {s.hunger > 0 && (
        <>
          <Row label={t("panel.hunger")}>{Math.round(s.hunger)}</Row>
          <Meter value={s.hunger} color="#e3b35a" />
        </>
      )}
      {s.infected && (
        <>
          <Row label={<span className="warn">{t("panel.infection")}</span>}>{Math.round(s.infection)}%</Row>
          <Meter value={s.infection} color="#9fbf6a" />
        </>
      )}
      {(s.infected || h.hp < h.max || s.hunger > 0) && (
        <details className="survivor-care" data-testid="survivor-care">
          <summary>{t("community.care")}</summary>
          {s.infected && <p>{t("community.infectionCare")}</p>}
          {h.hp < h.max && <p>{t("community.woundCare")}</p>}
          {s.hunger > 0 && <p>{t("community.hungerCare")}</p>}
        </details>
      )}
      <Row label={t("panel.weapon")}>
        {t(`weapon.${s.weapon}`)}
        {s.weapon !== "crowbar" && ` · ${s.ammo}`}
      </Row>
      {bagTotal(s.carry) > 0 && (
        <>
          <h4>{t("panel.carrying")}</h4>
          <Bag bag={s.carry} />
        </>
      )}
      <h4>{t("panel.skills")}</h4>
      <div className="skills">
        {(Object.keys(s.skills) as (keyof typeof s.skills)[]).map((k) => (
          <span key={k}>
            {t(`skill.${k}`)} <strong>{s.skills[k]}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

function StructurePanel({ sim, id }: { sim: Simulation; id: number }) {
  const t = useT();
  const game = useGame();
  const e = sim.state.entities.get(id)!;
  const s = e.structure!;
  const def = STRUCTURES[s.kind];
  const task = s.task >= 0 ? sim.state.tasks.get(s.task) : undefined;
  const repair = [...sim.state.tasks.values()].find((t) => t.type === "repair" && t.structures.includes(id));
  return (
    <>
      <div className="panel-head">
        <i className="swatch" style={{ background: `#${def.color.toString(16).padStart(6, "0")}` }} />
        <div>
          <h3 data-testid="panel-title">{t(`struct.${s.kind}`)}</h3>
          <small className="muted">{s.built ? t(`struct.desc.${s.kind}`) : t("panel.blueprint")}</small>
        </div>
      </div>
      <div className="panel-section">
        {s.built && e.health && (
          <>
            <Row label={t("panel.condition")}>
              {Math.round(e.health.hp)}/{e.health.max}
            </Row>
            <Meter value={e.health.hp} max={e.health.max} color="#5fd36b" />
          </>
        )}
        {!s.built && task && (
          <>
            <Row label={t("worksite.pieceProgress")}>
              <span data-testid="piece-progress">{Math.min(100, Math.floor((s.progress / def.work) * 100))}%</span>
            </Row>
            <Meter value={s.progress} max={def.work} color="#6fd0ff" />
            <Worksite sim={sim} task={task} showProgress={task.structures.length > 1} />
          </>
        )}
        {s.built && task && (
          <Row label={t(`task.${task.type}`)}>
            {task.assigned
              .map((w) => sim.state.entities.get(w)?.survivor?.name)
              .filter(Boolean)
              .join(", ") || "—"}
          </Row>
        )}
        {s.built && repair && (
          <>
            <h4>{t("panel.repairing")}</h4>
            <Worksite sim={sim} task={repair} />
          </>
        )}
        <button className="wide" onClick={() => game.command({ type: "demolish", structure: id })}>
          {s.built ? t("panel.demolish") : t("panel.cancel")}
        </button>
      </div>
    </>
  );
}
