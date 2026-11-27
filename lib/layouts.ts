export type Layout = {
  id: string;
  label: string;
  columns: number;
  rows: number;
  aspect: number;
};

export const layouts: Layout[] = [
  { id: "single", label: "Single", columns: 1, rows: 1, aspect: 4 / 3 },
  { id: "strip-3", label: "Strip 3", columns: 1, rows: 3, aspect: 4 / 3 },
  { id: "strip-4", label: "Strip 4", columns: 1, rows: 4, aspect: 4 / 3 },
  { id: "grid-4", label: "Kisi 2x2", columns: 2, rows: 2, aspect: 1 },
  { id: "grid-4-portrait", label: "Kisi 2x2 Potret", columns: 2, rows: 2, aspect: 3 / 4 },
  { id: "grid-6", label: "Kisi 2x3", columns: 2, rows: 3, aspect: 4 / 3 },
];
