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
