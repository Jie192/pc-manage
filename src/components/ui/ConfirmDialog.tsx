import { Button, Modal } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import { useAppStore } from '@/stores/useAppStore';

/**
 * Accessible Liquid Glass confirmation dialog backed by Ant Design Modal.
 * Closes immediately on confirm so long-running actions report live progress on-page
 * instead of freezing the user inside a modal spinner.
 */
export function ConfirmDialog() {
  const req = useAppStore((s) => s.confirmRequest);
  const closeConfirm = useAppStore((s) => s.closeConfirm);

  const handleConfirm = () => {
    if (!req) return;
    const callback = req.onConfirm;
    closeConfirm();
    void Promise.resolve(callback());
  };

  return (
    <Modal
      open={Boolean(req)}
      centered
      destroyOnHidden
      closable={false}
      width={448}
      onCancel={closeConfirm}
      footer={
        req ? (
          <div className="flex justify-end gap-2 pt-3 border-t pc-divider">
            <Button autoFocus onClick={closeConfirm}>
              {req.cancelLabel ?? '取消'}
            </Button>
            <Button
              type="primary"
              danger={Boolean(req.destructive)}
              onClick={handleConfirm}
            >
              {req.confirmLabel}
            </Button>
          </div>
        ) : null
      }
      styles={{
        body: { padding: '4px 0 8px 0' },
        footer: { marginTop: 12 },
      }}
    >
      {req && (
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-base ${
              req.destructive ? 'pc-badge-danger' : 'pc-badge-brand'
            }`}
          >
            <ExclamationCircleOutlined />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-base font-semibold leading-snug m-0">{req.title}</h2>
            <p className="text-[13px] pc-text-sec leading-relaxed whitespace-pre-line m-0">
              {req.description}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
