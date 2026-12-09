/** The trail tests' notes for the lab (counts, timings, OBJ files): written where the lab's folder can be made, and left out without a word where it cannot (a CI runner), so that no test fails for want of a disk. */
import * as fs from "node:fs";

export function existsSync(path: string): boolean {
  return fs.existsSync(path);
}

export function mkdirSync(path: string, options?: { recursive?: boolean }): void {
  try {
    fs.mkdirSync(path, options);
  } catch {
    // No lab here.
  }
}

export function writeFileSync(path: string, text: string): void {
  try {
    fs.writeFileSync(path, text);
  } catch {
    // No lab here.
  }
}
