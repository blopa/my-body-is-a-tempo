import { readFileSync } from "node:fs";
import path from "node:path";
import type { EnemyDef } from "@/lib/enemies";

/** The training monster, as shipped. */
export const slimeDef = (JSON.parse(readFileSync(path.join(process.cwd(), "content", "enemies.json"), "utf8")) as EnemyDef[]).find((e) => e.id === "slime") as EnemyDef;
