import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Empty } from 'antd';
import {
  AppstoreOutlined,
  FileOutlined,
  FolderOutlined,
  LockOutlined,
} from '@ant-design/icons';
import {
  computeSquarifiedLayout,
  prepareTreemapNodes,
  type TreemapNode,
} from '@/modules/disk/squarify';
import type { DiskNodeItem } from '@/types';
import { formatBytes } from '@/utils/format';

interface TreemapViewProps {
  items: DiskNodeItem[];
  hoveredId: number | null;
  onHoverChange: (id: number | null) => void;
  onDrillDown: (item: DiskNodeItem) => void;
}

/**
 * True proportional Squarified Treemap with Indigo Mist dual-theme tokens,
 * ResizeObserver responsiveness, bidirectional hover highlight, and Liquid Glass tooltip.
 */
export function TreemapView({
  items,
  hoveredId,
  onHoverChange,
  onDrillDown,
}: TreemapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [hoverInfo, setHoverInfo] = useState<{
    node: TreemapNode;
    cx: number;
    cy: number;
  } | null>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { nodes } = useMemo(() => prepareTreemapNodes(items), [items]);
  const rects = useMemo(
    () => computeSquarifiedLayout(nodes, size.w, size.h, 4),
    [nodes, size.w, size.h]
  );

  // Clear local tooltip when items change (e.g. after drilling down)
  useLayoutEffect(() => {
    setHoverInfo(null);
  }, [items]);

  if (nodes.length === 0) {
    return (
      <div className="h-[380px] rounded-xl pc-elevated flex items-center justify-center">
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="当前目录下暂无可统计的本地空间占用"
        />
      </div>
    );
  }

  const hasActiveHover = hoveredId !== null || hoverInfo !== null;

  // Keep tooltip clamped comfortably inside the Treemap container
  const tooltipW = 248;
  const tooltipH = 112;
  const tipLeft = hoverInfo
    ? Math.max(8, Math.min(size.w - tooltipW - 8, hoverInfo.cx + 14))
    : 0;
  const tipTop = hoverInfo
    ? hoverInfo.cy + tooltipH + 18 <= size.h
      ? hoverInfo.cy + 12
      : Math.max(8, hoverInfo.cy - tooltipH - 12)
    : 0;

  return (
    <div
      ref={containerRef}
      onMouseLeave={() => {
        setHoverInfo(null);
        onHoverChange(null);
      }}
      className="relative h-[380px] w-full rounded-xl pc-elevated overflow-hidden select-none"
    >
      {rects.map((rect) => {
        const { node, x, y, w, h } = rect;
        const isMatched =
          (node.item !== null && hoveredId === node.item.id) ||
          (hoverInfo !== null && hoverInfo.node.key === node.key);
        const dimmed = hasActiveHover && !isMatched;

        const showFull = w >= 112 && h >= 66;
        const showMeta = w >= 126 && h >= 90;
        const showCompact = !showFull && w >= 68 && h >= 42;
        const showTinyLabel = !showFull && !showCompact && w >= 42 && h >= 24;

        const baseBg = node.isOther
          ? 'var(--pc-bg-card)'
          : node.isDir
            ? `linear-gradient(145deg, color-mix(in srgb, ${node.color} 23%, var(--pc-bg-card-solid)), color-mix(in srgb, ${node.color} 13%, var(--pc-bg-card-solid)))`
            : `color-mix(in srgb, ${node.color} 11%, var(--pc-bg-card-solid))`;

        const hoverBg = node.isOther
          ? 'var(--pc-bg-hover)'
          : `linear-gradient(145deg, color-mix(in srgb, ${node.color} 34%, var(--pc-bg-card-solid)), color-mix(in srgb, ${node.color} 21%, var(--pc-bg-card-solid)))`;

        const borderColor = node.isOther
          ? 'var(--pc-border-strong)'
          : `color-mix(in srgb, ${node.color} ${isMatched ? '72%' : node.isDir ? '42%' : '28%'}, var(--pc-border))`;

        const radius = w < 22 || h < 22 ? 4 : 9;

        const handlePointerMove = (e: React.MouseEvent<HTMLButtonElement>) => {
          const box = containerRef.current?.getBoundingClientRect();
          if (!box) return;
          setHoverInfo({
            node,
            cx: e.clientX - box.left,
            cy: e.clientY - box.top,
          });
        };

        return (
          <button
            key={node.key}
            type="button"
            disabled={node.isOther}
            onClick={() => {
              if (node.item) {
                onDrillDown(node.item);
              }
            }}
            onMouseEnter={(e) => {
              onHoverChange(node.item ? node.item.id : null);
              handlePointerMove(e);
            }}
            onMouseMove={handlePointerMove}
            aria-label={`${node.name} ${formatBytes(node.sizeBytes)} (${node.sharePercent.toFixed(1)}%)`}
            style={{
              position: 'absolute',
              left: `${x}px`,
              top: `${y}px`,
              width: `${w}px`,
              height: `${h}px`,
              borderRadius: `${radius}px`,
              background: isMatched ? hoverBg : baseBg,
              border: `1px ${node.isDir || node.isOther ? 'solid' : 'dashed'} ${borderColor}`,
              boxShadow: isMatched
                ? `0 0 0 1.5px ${node.isOther ? 'var(--pc-brand)' : node.color}, 0 6px 18px rgba(0,0,0,0.14)`
                : 'inset 0 1px 0 rgba(255,255,255,0.14)',
              opacity: dimmed ? 0.72 : 1,
              zIndex: isMatched ? 10 : 1,
            }}
            className="text-left overflow-hidden transition-[opacity,box-shadow,background] duration-150 focus-visible:z-20"
          >
            {/* Subtle top color bar for directories */}
            {node.isDir && h >= 28 && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: '3px',
                  background: node.color,
                  opacity: isMatched ? 1 : 0.82,
                }}
              />
            )}

            {showFull && (
              <div className="h-full w-full p-2.5 pt-3 flex flex-col justify-between min-w-0">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {node.isOther ? (
                      <AppstoreOutlined className="text-[13px] shrink-0 pc-text-muted" />
                    ) : node.isDir ? (
                      <FolderOutlined
                        className="text-[13px] shrink-0"
                        style={{ color: node.color }}
                      />
                    ) : (
                      <FileOutlined className="text-[13px] shrink-0 pc-text-muted" />
                    )}
                    <span className="text-xs font-semibold truncate">{node.name}</span>
                    {node.item?.isProtected && (
                      <LockOutlined
                        className="text-[12px] shrink-0"
                        style={{ color: 'var(--pc-danger)' }}
                      />
                    )}
                  </div>
                  {showMeta && (
                    <div className="text-[11px] pc-text-sec truncate">
                      {node.isOther
                        ? '详见右侧列表'
                        : node.item?.tag ||
                          (node.isDir
                            ? `${node.item?.fileCount.toLocaleString() ?? 0} 个文件`
                            : node.item?.category)}
                    </div>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                  <span className="text-[13px] font-bold font-mono tabular truncate">
                    {formatBytes(node.sizeBytes)}
                  </span>
                  <span className="text-[11px] font-mono pc-text-sec tabular shrink-0">
                    {node.sharePercent.toFixed(1)}%
                  </span>
                </div>
              </div>
            )}

            {showCompact && (
              <div className="h-full w-full px-2 py-1.5 flex flex-col justify-between min-w-0">
                <span className="text-[11px] font-semibold truncate leading-tight">
                  {node.name}
                </span>
                <span className="text-[11px] font-mono font-semibold pc-text-sec tabular truncate leading-tight">
                  {formatBytes(node.sizeBytes)}
                </span>
              </div>
            )}

            {showTinyLabel && (
              <div className="h-full w-full px-1.5 flex items-center min-w-0">
                <span className="text-[10px] font-medium truncate leading-none">
                  {node.name}
                </span>
              </div>
            )}
          </button>
        );
      })}

      {/* Floating Liquid Glass Tooltip (auto-clamped inside container) */}
      {hoverInfo && (
        <div
          role="tooltip"
          style={{
            position: 'absolute',
            left: `${tipLeft}px`,
            top: `${tipTop}px`,
            width: `${tooltipW}px`,
            pointerEvents: 'none',
            zIndex: 30,
          }}
          className="pc-tooltip-box rounded-xl px-3 py-2.5 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold truncate">{hoverInfo.node.name}</span>
            <span className="font-mono font-semibold tabular shrink-0">
              {hoverInfo.node.sharePercent.toFixed(1)}%
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] opacity-85">
            <span className="font-mono tabular">{formatBytes(hoverInfo.node.sizeBytes)}</span>
            {hoverInfo.node.item && (
              <span>
                {hoverInfo.node.isDir
                  ? `${hoverInfo.node.item.fileCount.toLocaleString()} 文件`
                  : hoverInfo.node.item.category}
              </span>
            )}
          </div>

          {hoverInfo.node.item?.tag && (
            <div className="text-[11px] opacity-80 truncate">{hoverInfo.node.item.tag}</div>
          )}

          {hoverInfo.node.isOther && hoverInfo.node.otherSamples.length > 0 && (
            <div className="text-[11px] opacity-80 space-y-0.5 pt-1 border-t border-white/15">
              {hoverInfo.node.otherSamples.slice(0, 3).map((s) => (
                <div key={s.id} className="flex justify-between gap-2">
                  <span className="truncate">{s.name}</span>
                  <span className="font-mono tabular shrink-0">{formatBytes(s.sizeBytes)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="text-[11px] opacity-70 pt-0.5">
            {hoverInfo.node.isOther
              ? '小体积项目已聚合，可在右侧列表查看全部'
              : hoverInfo.node.isDir
                ? '点击区块下钻进入该目录'
                : '点击区块在资源管理器中定位文件'}
          </div>
        </div>
      )}
    </div>
  );
}
