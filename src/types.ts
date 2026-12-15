export interface PersonNode {
  id: string;
  name: string;
  spouseId?: string;
  spouseName?: string;
  children: PersonNode[];
}

export interface PositionedNode {
  node: PersonNode;
  x: number;
  y: number;
  width: number;
  parentX?: number;
  parentY?: number;
  collapsed: boolean;
}
