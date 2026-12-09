import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Battle, HIT_DAMAGE, hitEnemy, startBattle, stepBattle, upcoming } from "@/lib/combat";
import { type EnemyDef, STRIKE_LEAD, type Token, enemyProblems, flatten, phaseIndex, strikeLanes, survivable } from "@/lib/enemies";
import type { Lane } from "@/lib/lanes";

const enemies = JSON.parse(readFileSync(path.join(process.cwd(), "content", "enemies.json"), "utf8")) as EnemyDef[];
const byId = (id: string) => enemies.find((e) => e.id === id) as EnemyDef;
const tokens = (text: string) => text.split("") as Token[];
const withPattern = (cycle: string): EnemyDef => ({ ...byId("slime"), id: "test", phases: [{ fromHpFraction: 1, cycles: [cycle] }] });

/** Steps the fight with the player standing in the given lanes, one per step. */
function play(battle: Battle, lanes: Lane[]) {
  let current = battle;
  const results = [];
  for (const lane of lanes) {
    const result = stepBattle(current, lane);
    results.push(result);
    current = result.battle;
  }
  return { battle: current, results };
}

describe("the shipped enemies", () => {
  it("have no problems: every pattern strikes and can be dodged", () => {
    expect(enemyProblems(enemies)).toEqual([]);
  });

  it("include at least three regular enemies and one boss", () => {
    expect(enemies.filter((e) => !e.boss).length).toBeGreaterThanOrEqual(3);
    expect(enemies.some((e) => e.boss)).toBe(true);
  });

  it("are caught when a pattern has a bad token, never strikes, or cannot be dodged", () => {
    expect(enemyProblems([withPattern("..A.")]).join()).toContain("bad cycle");
    expect(enemyProblems([withPattern("....")]).join()).toContain("never strikes");
    // Left and middle, then middle and right on the very next beat: the safe lanes are two apart.
    expect(enemyProblems([withPattern("lr")]).join()).toContain("cannot be dodged");
  });
});

describe("strike lanes", () => {
  it("are a fixed lane, the player's lane, or a pair that always leaves one lane free", () => {
    expect(strikeLanes("0", 1)).toEqual([0]);
    expect(strikeLanes("2", 0)).toEqual([2]);
    expect(strikeLanes("p", 2)).toEqual([2]);
    expect(strikeLanes("s", 1)).toEqual([0, 2]);
    expect(strikeLanes("l", 0)).toEqual([0, 1]);
    expect(strikeLanes("r", 0)).toEqual([1, 2]);
    expect(strikeLanes(".", 1)).toEqual([]);
  });

  it("survivable knows when one move a beat is not enough", () => {
    expect(survivable(tokens("l.r."))).toBe(true);
    expect(survivable(tokens("l.r"))).toBe(false);
    expect(survivable(tokens("pp"))).toBe(true);
    expect(survivable(tokens("ss"))).toBe(true);
  });
});

describe("a fight step by step", () => {
  it("announces a strike when it reads it, and it lands STRIKE_LEAD steps later on that lane", () => {
    const { results } = play(startBattle(withPattern("1...")), [0, 0, 0, 0]);
    expect(results[0].announced).toEqual({ lanes: [1], in: STRIKE_LEAD });
    expect(results[1].landed).toEqual([]);
    expect(results[STRIKE_LEAD].landed).toEqual([{ lanes: [1], hit: false }]);
    expect(results[STRIKE_LEAD].playerDamage).toBe(0);
  });

  it("a strike hits a player standing in its lane when it lands, not when it is announced", () => {
    const { results } = play(startBattle(withPattern("1...")), [0, 1, 1]);
    expect(results[2].landed).toEqual([{ lanes: [1], hit: true }]);
    expect(results[2].playerDamage).toBe(byId("slime").damage);
  });

  it("an aimed strike takes the lane the player stood in when it was announced", () => {
    const { results } = play(startBattle(withPattern("p...")), [2, 2, 1]);
    expect(results[0].announced?.lanes).toEqual([2]);
    expect(results[2].landed).toEqual([{ lanes: [2], hit: false }]);
  });

  it("slime slams the player's lane every fourth step", () => {
    const { results } = play(startBattle(byId("slime")), Array(8).fill(1));
    expect(results.map((r) => (r.announced ? "x" : ".")).join("")).toBe("..x...x.");
  });

  it("can show the next tokens of the pattern", () => {
    expect(upcoming(startBattle(byId("slime")), 4).join("")).toBe(flatten(byId("slime").phases[0]).join(""));
  });
});

describe("hitting", () => {
  it("a perfect press does 2 damage, a good one 1", () => {
    expect(HIT_DAMAGE).toEqual({ perfect: 2, good: 1 });
    const slime = startBattle(byId("slime"));
    expect(hitEnemy(slime, "perfect").battle.enemyHp).toBe(slime.enemyHp - 2);
    expect(hitEnemy(slime, "good").battle.enemyHp).toBe(slime.enemyHp - 1);
  });

  it("defeats the enemy at zero, never below, and calls off its strikes", () => {
    const battle: Battle = { ...startBattle(byId("slime")), enemyHp: 1, strikes: [{ lanes: [1], in: 1 }] };
    const result = hitEnemy(battle, "perfect");
    expect(result).toMatchObject({ defeated: true, damage: 1 });
    expect(result.battle.enemyHp).toBe(0);
    expect(result.battle.strikes).toEqual([]);
  });

  it("a boss whose health falls enters its next phase: the pattern starts over and the strikes on their way stop", () => {
    const boss = byId("giant-slime");
    expect(phaseIndex(boss, boss.hp)).toBe(0);
    expect(phaseIndex(boss, boss.hp / 2)).toBe(1);
    const battle: Battle = { ...startBattle(boss), enemyHp: boss.hp / 2 + 1, cursor: 3, strikes: [{ lanes: [0], in: 2 }] };
    const result = hitEnemy(battle, "perfect");
    expect(result.enraged).toBe(true);
    expect(result.battle).toMatchObject({ phase: 1, cursor: 0, strikes: [] });
  });

  it("a fight is short: pressing perfect on every beat beats a slime in a handful of beats", () => {
    let battle = startBattle(byId("slime"));
    let beats = 0;
    while (battle.enemyHp > 0 && beats < 20) {
      battle = hitEnemy(battle, "perfect").battle;
      if (battle.enemyHp > 0) battle = stepBattle(battle, 1).battle;
      beats++;
    }
    expect(beats).toBeLessThanOrEqual(5);
  });
});
