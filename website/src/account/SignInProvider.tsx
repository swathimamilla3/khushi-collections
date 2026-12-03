import { Overlay } from '@shared/ui/Dialog';
import { type ReactNode, useMemo, useState } from 'react';
import { SignInFlow } from './SignInFlow';
import { WindowContext, type Windows } from './window-context';

/** The window for everything that verifies a phone. */
export function SignInProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ title: string; content: ReactNode } | null>(null);
  const windows = useMemo<Windows>(() => {
    const close = () => setCurrent(null);
    const show = (title: string, content: ReactNode) => setCurrent({ title, content });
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
