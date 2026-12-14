import { PageLayout } from '@/components/Layout/PageLayout';
import { SegmentedTabs } from '@/components/ui/Primitives';
import {
  getToolboxToolById,
  TOOLBOX_TOOLS,
  type ToolboxToolId,
} from '@/modules/toolbox/registry';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';

const SHORT_LABELS: Record<ToolboxToolId, string> = {
  network: '网络与 IP',
  hosts: 'Hosts 入口',
  env: '环境变量与 PATH',
  sysinfo: '系统与硬件摘要',
};

export function ToolboxPage() {
  const activeToolId = useToolboxStore((s) => s.activeToolId);
  const openTool = useToolboxStore((s) => s.openTool);

  const activeTool = getToolboxToolById(activeToolId) ?? TOOLBOX_TOOLS[0];
  const ToolComponent = activeTool.component;

  return (
    <PageLayout
      header={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="pc-page-title m-0">实用工具箱</h1>
            <p className="text-[13px] pc-text-sec mt-0.5 mb-0 truncate">
              {activeTool.description}
            </p>
          </div>

          <SegmentedTabs<ToolboxToolId>
            value={activeTool.id}
            onChange={(id) => openTool(id)}
            options={TOOLBOX_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return {
                value: tool.id,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon />
                    <span>{SHORT_LABELS[tool.id] ?? tool.title}</span>
                  </span>
                ),
              };
            })}
          />
        </div>
      }
    >
      <ToolComponent />
    </PageLayout>
  );
}
