import { engine } from "@/store/timing";
import { runDemo } from "./runner";
import type { SessionType } from "./simulator";

export function startDemo(session: SessionType): void {
  engine.startDemo(
    (ingest) => runDemo({ session }, ingest),
    session === "race" ? "Rennen" : "Qualifying",
  );
}
