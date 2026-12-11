import type { DiskNodeItem } from '@/types';

export const TREEMAP_CHART_COLORS = [
  'var(--pc-chart-1)',
  'var(--pc-chart-2)',
  'var(--pc-chart-3)',
  'var(--pc-chart-4)',
  'var(--pc-chart-5)',
  'var(--pc-chart-6)',
] as const;

export interface TreemapNode {
  key: string;
  item: DiskNodeItem | null; // null for aggregated "Other N items" bucket
  name: string;
  sizeBytes: number;
  sharePercent: number;
  isDir: boolean;
  isOther: boolean;
  otherCount: number;
  otherSamples: DiskNodeItem[];
  color: string;
}

export interface TreemapRect {
  node: TreemapNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Deterministic palette color for an item index so Treemap tiles and list dots always match. */
export function getDiskItemColor(index: number): string {
  return TREEMAP_CHART_COLORS[index % TREEMAP_CHART_COLORS.length];
}

/**
 * Prepare sorted Treemap nodes from directory children.
 * Keeps up to `maxTiles` meaningful items (each >= minSharePercent or within top 12)
 * and rolls remaining tiny fragments into one clean "其他 N 项" tile.
 */
export function prepareTreemapNodes(
  items: DiskNodeItem[],
  maxTiles = 24,
  minSharePercent = 0.6
): { nodes: TreemapNode[]; colorById: Map<number, string> } {
  const positive = items.filter((i) => i.sizeBytes > 0);
  const colorById = new Map<number, string>();
  if (positive.length === 0) {
    return { nodes: [], colorById };
  }

  const totalBytes = positive.reduce((acc, i) => acc + i.sizeBytes, 0);
  const sorted = [...positive].sort((a, b) => b.sizeBytes - a.sizeBytes);

  const primary: DiskNodeItem[] = [];
  const rest: DiskNodeItem[] = [];

  sorted.forEach((item, idx) => {
    const share = totalBytes > 0 ? (item.sizeBytes / totalBytes) * 100 : 0;
    if (primary.length < maxTiles && (idx < 12 || share >= minSharePercent)) {
      primary.push(item);
    } else {
      rest.push(item);
    }
  });

  // If only 1 item landed in `rest`, show it directly rather than "其他 1 项"
  if (rest.length === 1) {
    primary.push(rest.pop()!);
  }

  const nodes: TreemapNode[] = primary.map((item, idx) => {
    const color = getDiskItemColor(idx);
    colorById.set(item.id, color);
    return {
      key: String(item.id),
      item,
      name: item.name,
      sizeBytes: item.sizeBytes,
      sharePercent: totalBytes > 0 ? (item.sizeBytes / totalBytes) * 100 : item.sharePercent,
      isDir: item.isDir,
      isOther: false,
      otherCount: 0,
      otherSamples: [],
      color,
    };
  });

  if (rest.length > 0) {
    const restBytes = rest.reduce((acc, i) => acc + i.sizeBytes, 0);
    nodes.push({
      key: '__other__',
      item: null,
      name: `其他 ${rest.length} 项`,
      sizeBytes: restBytes,
      sharePercent: totalBytes > 0 ? (restBytes / totalBytes) * 100 : 0,
      isDir: false,
      isOther: true,
      otherCount: rest.length,
      otherSamples: rest.slice(0, 5),
      color: 'var(--pc-text-muted)',
    });
  }

  return { nodes, colorById };
}

interface WeightedNode {
  node: TreemapNode;
  area: number;
}

function worstAspectRatio(row: WeightedNode[], sideLength: number): number {
  if (row.length === 0 || sideLength <= 0) return Infinity;
  let sum = 0;
  let maxA = 0;
  let minA = Infinity;
  for (const r of row) {
    sum += r.area;
    if (r.area > maxA) maxA = r.area;
    if (r.area < minA) minA = r.area;
  }
  if (sum <= 0 || minA <= 0) return Infinity;
  const s2 = sideLength * sideLength;
  const sum2 = sum * sum;
  return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
}

/**
 * Bruls–Huizing–van Wijk Squarified Treemap layout algorithm.
 * Produces optimal aspect ratios so rectangle areas strictly match byte proportions.
 */
export function computeSquarifiedLayout(
  nodes: TreemapNode[],
  width: number,
  height: number,
  gap = 3
): TreemapRect[] {
  if (nodes.length === 0 || width <= 4 || height <= 4) return [];

  const totalWeight = nodes.reduce((acc, n) => acc + Math.max(0, n.sizeBytes), 0);
  if (totalWeight <= 0) return [];

  const totalArea = width * height;
  const remaining: WeightedNode[] = nodes
    .filter((n) => n.sizeBytes > 0)
    .map((node) => ({
      node,
      area: (node.sizeBytes / totalWeight) * totalArea,
    }));

  const rects: TreemapRect[] = [];
  let rx = 0;
  let ry = 0;
  let rw = width;
  let rh = height;

  const commitRow = (row: WeightedNode[]) => {
    const rowArea = row.reduce((acc, r) => acc + r.area, 0);
    if (rowArea <= 0 || rw <= 0 || rh <= 0) return;

    if (rw >= rh) {
      // Lay out vertical column on left edge
      const colW = Math.min(rw, rowArea / rh);
      let cy = ry;
      for (let i = 0; i < row.length; i++) {
        const isLast = i === row.length - 1;
        const itemH = isLast ? Math.max(0, ry + rh - cy) : row[i].area / Math.max(colW, 1e-6);
        rects.push({
          node: row[i].node,
          x: rx,
          y: cy,
          w: colW,
          h: itemH,
        });
        cy += itemH;
      }
      rx += colW;
      rw = Math.max(0, rw - colW);
    } else {
      // Lay out horizontal strip on top edge
      const stripH = Math.min(rh, rowArea / rw);
      let cx = rx;
      for (let i = 0; i < row.length; i++) {
        const isLast = i === row.length - 1;
        const itemW = isLast ? Math.max(0, rx + rw - cx) : row[i].area / Math.max(stripH, 1e-6);
        rects.push({
          node: row[i].node,
          x: cx,
          y: ry,
          w: itemW,
          h: stripH,
        });
        cx += itemW;
      }
      ry += stripH;
      rh = Math.max(0, rh - stripH);
    }
  };

  let idx = 0;
  let currentRow: WeightedNode[] = [];

  while (idx < remaining.length) {
    const next = remaining[idx];
    const shortSide = Math.min(rw, rh);
    if (currentRow.length === 0) {
      currentRow.push(next);
      idx++;
      continue;
    }

    const currentWorst = worstAspectRatio(currentRow, shortSide);
    const nextWorst = worstAspectRatio([...currentRow, next], shortSide);
    if (nextWorst <= currentWorst) {
      currentRow.push(next);
      idx++;
    } else {
      commitRow(currentRow);
      currentRow = [];
    }
  }

  if (currentRow.length > 0) {
    commitRow(currentRow);
  }

  // Apply crisp inner gutter while ensuring minimum visible box dimensions
  const halfGap = gap / 2;
  return rects.map((r) => {
    const x = r.x + halfGap;
    const y = r.y + halfGap;
    const w = Math.max(2, r.w - gap);
    const h = Math.max(2, r.h - gap);
    return { node: r.node, x, y, w, h };
  });
}
