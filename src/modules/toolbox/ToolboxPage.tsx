import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/Primitives';
import {
  getToolboxToolById,
  TOOLBOX_TOOLS,
  type ToolboxCategory,
} from '@/modules/toolbox/registry';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';

const CATEGORY_OPTIONS: { value: ToolboxCategory; label: string }[] = [
  { value: 'all', label: '全部工具' },
  { value: 'network', label: '网络' },
  { value: 'system', label: '系统' },
];

export function ToolboxPage() {
  const activeToolId = useToolboxStore((s) => s.activeToolId);
  const openTool = useToolboxStore((s) => s.openTool);
  const closeTool = useToolboxStore((s) => s.closeTool);

  const [category, setCategory] = useState<ToolboxCategory>('all');
  const [query, setQuery] = useState('');

  const activeTool = getToolboxToolById(activeToolId);

  // Support Esc key to return to the Toolbox launcher when not typing inside an input
  useEffect(() => {
    if (!activeTool) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      closeTool();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool, closeTool]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLBOX_TOOLS.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  // Inside a specific tool view
  if (activeTool) {
    const ToolComponent = activeTool.component;
    const Icon = activeTool.icon;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={closeTool}
              className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              返回工具箱
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                style={{ background: activeTool.accentBg, color: activeTool.accentColor }}
              >
                <Icon className="w-4.5 h-4.5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="pc-page-title truncate">{activeTool.title}</h1>
                  <span className="px-2 py-0.5 rounded-full text-xs pc-badge-brand shrink-0">
                    {activeTool.categoryLabel}
                  </span>
                </div>
                <p className="text-[13px] pc-text-sec truncate">{activeTool.description}</p>
              </div>
            </div>
          </div>
        </div>

        <ToolComponent />
      </div>
    );
  }

  // Toolbox Hub Launcher view (each tool is an individual entry card)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">实用工具箱</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 tabular">
            已集成 {TOOLBOX_TOOLS.length} 项常用系统与网络小工具，点击任意卡片进入使用
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 pc-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索工具名称或关键词..."
              className="pl-9 pr-3 py-1.5 rounded-[10px] text-[13px] pc-elevated outline-none w-52 min-h-[34px]"
            />
          </div>
          <SegmentedTabs<ToolboxCategory>
            value={category}
            onChange={setCategory}
            options={CATEGORY_OPTIONS}
          />
        </div>
      </div>

      {filteredTools.length === 0 ? (
        <div className="rounded-2xl pc-card p-10 text-center text-[13px] pc-text-muted">
          没有找到匹配「{query}」的小工具
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => openTool(tool.id)}
                className="group rounded-2xl pc-card p-5 text-left flex flex-col justify-between gap-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--pc-border-strong)]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className="w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0"
                      style={{ background: tool.accentBg, color: tool.accentColor }}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs pc-elevated pc-text-sec">
                      {tool.categoryLabel}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-[15px] font-semibold tracking-tight group-hover:text-[var(--pc-brand-text)] transition-colors">
                      {tool.title}
                    </h2>
                    <p className="text-[13px] pc-text-sec mt-1.5 leading-relaxed line-clamp-2">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t pc-divider text-xs font-medium pc-link">
                  <span>进入工具</span>
                  <ChevronRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
