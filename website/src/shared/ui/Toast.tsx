import { X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { cx } from '../cx';
import { IconButton } from './IconButton';
import { type ShowToast, ToastContext, type ToastTone } from './toast-context';

const VISIBLE_MS = 2_500;

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const show = useCallback<ShowToast>((message, tone = 'success') => {
    nextId.current += 1;
    const id = nextId.current;
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
  }, []);
  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+var(--bottom-bar,0px))] z-40 flex flex-col items-center gap-2"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => onDismiss(item.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [held, item.id, onDismiss]);

  return (
    <div
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={cx(
        'on-dark pointer-events-auto flex max-w-md items-center gap-3 rounded-3xl py-2 pr-2 pl-5 text-white shadow-soft',
        item.tone === 'error' ? 'bg-danger' : 'bg-success',
      )}
    >
      <p className="wrap-anywhere">
        {item.tone === 'error' && <span className="sr-only">Error: </span>}
        {item.message}
      </p>
      <IconButton label="Dismiss message" onClick={() => onDismiss(item.id)}>
        <X aria-hidden className="size-5" />
      </IconButton>
    </div>
  );
}
