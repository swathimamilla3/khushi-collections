import { Overlay } from '@shared/ui/Dialog';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { SignInFlow } from './SignInFlow';
import { WindowContext, type Windows } from './window-context';

/** The window for everything that verifies a phone. */
export function SignInProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ title: string; content: ReactNode } | null>(null);
  // Remembered before the page becomes inert, which takes its focus away.
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (current !== null) return;
    if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus({ preventScroll: true });
    opener.current = null;
  }, [current]);
  const windows = useMemo<Windows>(() => {
    const close = () => setCurrent(null);
    const show = (title: string, content: ReactNode) => {
      opener.current ??= document.activeElement;
      setCurrent({ title, content });
    };
    return { show, close, signIn: () => show('Sign in', <SignInFlow onDone={close} />) };
  }, []);
  return (
    <WindowContext value={windows}>
      {/* Not a native modal: that would also make the captcha's own window unusable. */}
      <div inert={current !== null}>{children}</div>
      <Overlay open={current !== null} onClose={windows.close} title={current?.title ?? ''}>
        {current?.content}
      </Overlay>
    </WindowContext>
  );
}
