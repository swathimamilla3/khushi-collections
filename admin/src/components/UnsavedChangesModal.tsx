import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import type { Blocker } from 'react-router';

interface Props {
  blocker: Blocker;
}

export function UnsavedChangesModal({ blocker }: Props) {
  const open = blocker.state === 'blocked';
  return (
    <Modal open={open} onClose={() => blocker.reset?.()} title="Unsaved changes">
      <div className="space-y-4">
        <p className="text-sm text-dark">
          You have unsaved changes. If you leave this page now, those changes will be lost.
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => blocker.reset?.()}>
            Stay on page
          </Button>
          <Button variant="primary" onClick={() => blocker.proceed?.()}>
            Leave without saving
          </Button>
        </div>
      </div>
    </Modal>
  );
}
