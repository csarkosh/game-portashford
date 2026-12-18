import { parse } from "yaml";
import source from "./dialogue.yaml?raw";
import recordings from "./takes.json";

type Line = { speaker: "Mum" | "Player" | "Shadows"; text: string; at?: number };
export const script: Record<keyof typeof recordings, Line> = parse(source);
type Take = { text: string; start: number; duration: number };
const takes: Partial<Record<keyof typeof script, Take>> = recordings;
export const spoken = new Map<string, Take & { phone: boolean }>();
export const whispers: Take[] = [];
export const call: [number, string][] = [];
for (const key of Object.keys(script) as (keyof typeof script)[]) {
  const line = script[key],
    take = takes[key];
  const phone = line.speaker === "Mum";
  const caption = phone ? "“" + line.text + "”" : line.text;
  if (line.at !== undefined) call.push([line.at, caption]);
  // An edited line can be reviewed as a caption before its replacement take exists.
  if (take?.text !== line.text) continue;
  if (line.speaker === "Shadows") whispers.push(take);
  else spoken.set(caption, { ...take, phone });
}
call.sort((a, b) => a[0] - b[0]);
