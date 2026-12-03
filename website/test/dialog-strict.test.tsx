import { fireEvent, render, screen } from '@testing-library/react';
import { Drawer, Modal, Overlay } from '@shared/ui/Dialog';
import { act, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const proto = HTMLDialogElement.prototype;
const { close } = proto;
const queued = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(() => {
  // As in browsers, where the event of close() comes later.
  proto.close = function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    setTimeout(() => this.dispatchEvent(new Event('close')));
  };
});
afterEach(() => {
  proto.close = close;
});

describe.each([['Modal', Modal], ['Drawer', Drawer], ['Overlay', Overlay]] as const)('%s mounted open under StrictMode', (_name, Dialog) => {
  it('stays open', async () => {
    const onClose = vi.fn();
    render(<StrictMode><Dialog open title="Example" onClose={onClose}>Content</Dialog></StrictMode>);
    await queued();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveProperty('open', true);
  });

  it('still says when the browser closed it', async () => {
    const onClose = vi.fn();
    render(<StrictMode><Dialog open title="Example" onClose={onClose}>Content</Dialog></StrictMode>);
    await queued();
    screen.getByRole<HTMLDialogElement>('dialog').close();
    await queued();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes with its button', async () => {
    const onClose = vi.fn();
    render(<StrictMode><Dialog open title="Example" onClose={onClose}>Content</Dialog></StrictMode>);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await queued();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
