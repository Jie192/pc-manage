import { useEffect } from 'react';
import { BellOutlined, LineChartOutlined } from '@ant-design/icons';
import { PageLayout } from '@/components/Layout/PageLayout';
import { SegmentedTabs } from '@/components/ui/Primitives';
import { MemoryMonitorPage } from '@/modules/memory/MemoryMonitorPage';
import { MemoryRulesPage } from '@/modules/rules/MemoryRulesPage';
import { useMemoryStore, type MemorySubView } from '@/modules/memory/useMemoryStore';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';

export function MemoryPage() {
  const subView = useMemoryStore((s) => s.subView);
  const enabledRuleCount = useMemoryStore((s) => s.enabledRuleCount);
  const backToMonitor = useMemoryStore((s) => s.backToMonitor);
  const openRules = useMemoryStore((s) => s.openRules);
  const refreshEnabledRuleCount = useMemoryStore((s) => s.refreshEnabledRuleCount);

  useEffect(() => {
    refreshEnabledRuleCount();
  }, [refreshEnabledRuleCount]);

  const handleTabChange = (next: MemorySubView) => {
    if (next === 'rules') openRules();
    else backToMonitor();
  };

  if (subView === 'rules') {
    return (
      <PageLayout
        header={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="pc-page-title m-0">进程与性能</h1>
              <p className="text-[13px] pc-text-sec mt-0.5 mb-0 flex items-center flex-wrap gap-x-1">
                <span>自动化内存规则 · 强制持续超标</span>
                <TermHelp content={GLOSSARY.ruleSustain} label="持续超标时长" placement="bottom" />
                <span>与 ≥ 5 分钟冷却保护</span>
                <TermHelp content={GLOSSARY.ruleCooldown} label="冷却保护时间" placement="bottom" />
              </p>
            </div>
            <SegmentedTabs<MemorySubView>
              value="rules"
              onChange={handleTabChange}
              options={[
                {
                  value: 'monitor',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <LineChartOutlined />
                      <span>实时监控</span>
                    </span>
                  ),
                },
                {
                  value: 'rules',
                  label: (
                    <span className="inline-flex items-center gap-1.5 tabular">
                      <BellOutlined />
                      <span>自动化规则{enabledRuleCount > 0 ? ` (${enabledRuleCount})` : ''}</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>
        }
      >
        <MemoryRulesPage embedded />
      </PageLayout>
    );
  }

  return <MemoryMonitorPage />;
}
