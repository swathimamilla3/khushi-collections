import { X } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { cx } from '../cx';
import { IconButton } from './IconButton';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

interface BaseProps extends Props {
  /** False when something outside must stay usable, such as a captcha. The owner then makes the page inert. */
  modal?: boolean;
  className: string;
}

/** Native modal dialog: the browser makes the rest of the page inert. */
function DialogBase({ open, onClose, title, children, className, modal = true }: BaseProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    if (modal) dialog.showModal();
    else dialog.show();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, modal]);

  // Native dialogs let Tab leave for the browser's own controls; keep it inside.
  const wrapTab = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape' && !modal) {
      event.preventDefault();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => element.checkVisibility?.() ?? true,
    );
    const first = items[0];
    const last = items.at(-1);
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === event.currentTarget)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    // The key handler only wraps focus, and the click handler is the mouse equivalent of Escape.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onKeyDown={wrapTab}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // The event of an earlier close() can arrive after the dialog was opened again.
        if (open && !event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cx('bg-cream p-0 text-dark', className)}
    >
      {open && (
        <div className="flex max-h-full min-h-full flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
            <h2 id={titleId} className="text-lg font-semibold wrap-anywhere">
              {title}
            </h2>
            <IconButton label="Close" onClick={onClose}>
              <X aria-hidden />
            </IconButton>
          </div>
          <div className="flex-1 overflow-y-auto p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export function Modal({ wide = false, ...props }: Props & { wide?: boolean }) {
  return (
    <DialogBase
      {...props}
      className={cx(
        'm-auto max-h-[calc(100dvh-2rem)] rounded-3xl shadow-soft',
        wide ? 'w-[min(64rem,calc(100vw-2rem))]' : 'w-[min(32rem,calc(100vw-2rem))]',
      )}
    />
  );
}

/** Looks like Modal but leaves the rest of the document alone. */
export function Overlay(props: Props) {
  return (
    <>
      {props.open && <div aria-hidden onClick={props.onClose} className="fixed inset-0 z-30 bg-black/50" />}
      <DialogBase
        {...props}
        modal={false}
        className="fixed inset-0 z-30 m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] rounded-3xl shadow-soft"
      />
    </>
  );
}

export function Drawer({ side = 'left', ...props }: Props & { side?: 'left' | 'right' }) {
  return (
    <DialogBase
      {...props}
      className={cx(
        'fixed inset-y-0 m-0 h-dvh max-h-none w-[min(22rem,calc(100vw-2.5rem))] max-w-none',
        side === 'left' ? 'right-auto left-0' : 'right-0 left-auto',
      )}
    />
  );
}
