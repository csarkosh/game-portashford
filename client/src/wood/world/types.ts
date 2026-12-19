export type Theme = "mill" | "well" | "lodge";
export type Role = "entrance" | "passage" | "small" | "large" | "record" | "tool" | "break" | "dead";
// 0 = away from the church (+v), 1 = +u, 2 = toward the church (-v), 3 = -u
export type Side = 0 | 1 | 2 | 3;
export type Edge = "wall" | "open" | "locked" | "shortcut" | "entrance";
export type Cell = { u: number; v: number; role: Role; edges: [Edge, Edge, Edge, Edge] };
export type AreaLayout = {
  cells: Cell[]; // 6 to 9
  main: number[]; // cell indices from the entrance to the break, 3 to 5 long
  record: number; // the cell holding the record
  tool: number; // the cell holding a tool, or -1
  locked: { cell: number; side: Side }[]; // 0 or 2 entries, both on the main path, in walking order
  shortcut: { cell: number; side: Side }; // on or beside the break cell, side 2 unless the cell has none free
};

import type { Point, Solid } from "../region.js";

export type Puzzle =
  | { kind: "sluices"; gates: 2 | 3 | 4; fault: number } // mill: which sluice is the faulty one
  | { kind: "winch"; pawls: 2 | 3 | 4; fault: number; turns: 3 }
  | { kind: "trace"; runs: 2 | 3 | 4; line: number }; // lodge: which run is the phone line
export type ToolId = 0 | 1;
export type Area = {
  index: 0 | 1 | 2;
  theme: Theme; // areas[0] mill, [1] well, [2] lodge
  origin: Point; // world position of the entrance edge's midpoint
  ahead: Point; // unit vector: +v, away from the church
  right: Point; // unit vector: +u
  cell: number; // cell width in metres
  layout: AreaLayout;
  barred: boolean;
  tool: ToolId | -1;
  puzzle: Puzzle;
};
export type PathTheme = Theme | "road";
export type PathKind = "main" | "braid" | "link" | "spur" | "shortcut" | "road";
export type Path = {
  id: number; // its index in world.paths
  kind: PathKind;
  theme: PathTheme; // the site it leads to; "road" for the way in from the trailhead
  site: number; // the area index the theme comes from, -1 for the road
  line: Point[]; // centre line, consecutive points at most 3 m apart, from junction `from` to junction `to`
  from: number; // junction id
  to: number; // junction id
  length: number; // summed length of `line`
};
export type JunctionKind = "glade" | "fork" | "cross" | "clearing" | "entrance" | "shortcut" | "end" | "trailhead";
export type Junction = { id: number; kind: JunctionKind; at: Point; r: number }; // r: radius of open ground here
export type Mark = { at: Point; path: number; theme: PathTheme; kind: 0 | 1 | 2 | 3; side: -1 | 1 }; // a waymark beside a path
export type Gate = { at: Point; half: number };
export type World = {
  gen: number;
  seed: number;
  radius: number; // the farthest point of anything from the tower, and 10 m
  glade: number; // radius of the open ground round the church, from the tower
  half: number; // a path's half-width
  tower: Point;
  wall: number; // churchGround
  gates: [Gate, Gate, Gate]; // church gate i faces the mouth of main path i
  start: Point; // the trailhead
  areas: [Area, Area, Area];
  barred: 0 | 1 | 2;
  trails: Point[][]; // trailhead to a church gate; church gate i along main path i to area i; then every other path
  paths: Path[];
  junctions: Junction[];
  marks: Mark[];
  poles: Point[][]; // run i: from church gate i to area i's break, nearest the church first
  trees: Solid[];
};
