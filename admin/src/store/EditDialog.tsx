import { errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { useToast } from '@shared/ui/toast-context';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';

type Problems<T> = Partial<Record<keyof T, string | undefined>>;

interface Props<T> {
  title: string;
  start: T;
  check: (form: T) => Problems<T>;
  save: (form: T) => Promise<unknown>;
  onClose: () => void;
  children: (fields: { form: T; set: (change: Partial<T>) => void; problems: Problems<T> }) => ReactNode;
}

/** Adds or changes one thing. Asks before what was typed is lost. */
export function EditDialog<T extends object>({ title, start, check, save, onClose, children }: Props<T>) {
  const client = useQueryClient();
  const toast = useToast();
  const [first] = useState(start);
  const [form, setForm] = useState(start);
  const [problems, setProblems] = useState<Problems<T>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const running = useRef(false);
  const element = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.values(problems).some((p) => p !== undefined)) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);
  const close = () => {
    if (running.current) return;
    if (JSON.stringify(form) !== JSON.stringify(first) && !leaving) setLeaving(true);
    else onClose();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (running.current) return;
    const found = check(form);
    setProblems(found);
    setFailure('');
    setLeaving(false);
    if (Object.values(found).some((p) => p !== undefined)) return;
    running.current = true;
    setBusy(true);
    let saved = false;
    try {
      await save(form);
      saved = true;
    } catch (error) {
      setFailure(errorText(error));
    }
    await client.invalidateQueries({ queryKey: ['admin'] });
    running.current = false;
    setBusy(false);
    if (saved) {
      toast('Saved. The store shows it now.');
      onClose();
    }
  };
  const set = (change: Partial<T>) => {
    setLeaving(false);
    setForm((now) => ({ ...now, ...change }));
  };
  return (
    <Modal open onClose={close} title={title}>
      <form ref={element} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        {children({ form, set, problems })}
        {(failure || leaving) && (
          <p role="alert" className="text-danger">
            {leaving ? 'What you typed is not saved. Press Discard to leave it.' : failure}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy}>
            Save
          </Button>
          <Button variant="secondary" onClick={close}>
            {leaving ? 'Discard' : 'Cancel'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
