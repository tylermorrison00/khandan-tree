import { PersonNode, PositionedNode } from './types';

export const NODE_HEIGHT = 64;
const MIN_NODE_WIDTH = 156;
const MAX_NODE_WIDTH = 360;
const H_GAP = 32;
const V_GAP = 76;

export function getNodeWidth(name: string): number {
  const len = (name || '').trim().length;
  return Math.max(MIN_NODE_WIDTH, Math.min(MAX_NODE_WIDTH, len * 12 + 48));
}

function getSubtreeWidth(
  node: PersonNode,
  collapsedIds: Set<string>
): number {
  const ownWidth = getNodeWidth(node.name);
  const isCollapsed = collapsedIds.has(node.id);
  if (isCollapsed || !node.children || node.children.length === 0) {
    return ownWidth;
  }
  const childrenWidths = node.children.map((c) =>
    getSubtreeWidth(c, collapsedIds)
  );
  const total =
    childrenWidths.reduce((sum, w) => sum + w, 0) +
    H_GAP * (node.children.length - 1);
  return Math.max(ownWidth, total);
}

export function layoutTree(
  root: PersonNode,
  collapsedIds: Set<string>
): { nodes: PositionedNode[]; width: number; height: number } {
  const nodes: PositionedNode[] = [];
  let maxX = 0;
  let maxY = 0;

  function place(
    node: PersonNode,
    left: number,
    top: number,
    parentX?: number,
    parentY?: number
  ) {
    const ownWidth = getNodeWidth(node.name);
    const subtreeWidth = getSubtreeWidth(node, collapsedIds);
    const x = left + subtreeWidth / 2 - ownWidth / 2;
    const y = top;
    const isCollapsed = collapsedIds.has(node.id);

    nodes.push({
      node,
      x,
      y,
      width: ownWidth,
      parentX,
      parentY,
      collapsed: isCollapsed,
    });

    maxX = Math.max(maxX, x + ownWidth);
    maxY = Math.max(maxY, y + NODE_HEIGHT);

    if (!isCollapsed && node.children && node.children.length > 0) {
      const childrenTotalWidth =
        node.children.reduce(
          (sum, c) => sum + getSubtreeWidth(c, collapsedIds),
          0
        ) +
        H_GAP * (node.children.length - 1);

      let cursorX = left + (subtreeWidth - childrenTotalWidth) / 2;
      const childTop = top + NODE_HEIGHT + V_GAP;

      for (const child of node.children) {
        const cw = getSubtreeWidth(child, collapsedIds);
        place(
          child,
          cursorX,
          childTop,
          x + ownWidth / 2,
          y + NODE_HEIGHT
        );
        cursorX += cw + H_GAP;
      }
    }
  }

  place(root, 40, 40);
  return { nodes, width: maxX + 40, height: maxY + 40 };
}

export function countMembers(node: PersonNode): number {
  return (
    1 +
    (node.children || []).reduce((sum, child) => sum + countMembers(child), 0)
  );
}

export function findNodeInfo(
  root: PersonNode,
  targetId: string,
  parent: PersonNode | null = null,
  ancestors: string[] = []
): { node: PersonNode; parent: PersonNode | null; ancestors: string[] } | null {
  if (root.id === targetId) {
    return { node: root, parent, ancestors };
  }
  for (const child of root.children || []) {
    const found = findNodeInfo(child, targetId, root, [...ancestors, root.id]);
    if (found) return found;
  }
  return null;
}

export function flattenNodes(
  root: PersonNode,
  parentName?: string
): Array<{ id: string; name: string; parentName?: string }> {
  const list: Array<{ id: string; name: string; parentName?: string }> = [
    { id: root.id, name: root.name, parentName },
  ];
  for (const child of root.children || []) {
    list.push(...flattenNodes(child, root.name));
  }
  return list;
}

export function setSpouseLink(
  root: PersonNode,
  personId: string,
  spouseId?: string,
  spouseName?: string
): PersonNode {
  function mapTree(node: PersonNode): PersonNode {
    let next = { ...node };
    if (node.id === personId) {
      next.spouseId = spouseId || undefined;
      next.spouseName = spouseId ? undefined : spouseName?.trim() || undefined;
    } else if (spouseId && node.id === spouseId) {
      next.spouseId = personId;
      next.spouseName = undefined;
    } else if (node.spouseId === personId && node.id !== spouseId) {
      next.spouseId = undefined;
    }
    next.children = (node.children || []).map(mapTree);
    return next;
  }
  return mapTree(root);
}

export function addChildNode(
  root: PersonNode,
  parentId: string,
  name: string
): PersonNode {
  if (root.id === parentId) {
    const newChild: PersonNode = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      children: [],
    };
    return {
      ...root,
      children: [...(root.children || []), newChild],
    };
  }
  return {
    ...root,
    children: (root.children || []).map((c) =>
      addChildNode(c, parentId, name)
    ),
  };
}

export function renameNode(
  root: PersonNode,
  targetId: string,
  newName: string
): PersonNode {
  if (root.id === targetId) {
    return { ...root, name: newName.trim() };
  }
  return {
    ...root,
    children: (root.children || []).map((c) =>
      renameNode(c, targetId, newName)
    ),
  };
}

export function deleteNode(root: PersonNode, targetId: string): PersonNode {
  return {
    ...root,
    children: (root.children || [])
      .filter((c) => c.id !== targetId)
      .map((c) => deleteNode(c, targetId)),
  };
}
