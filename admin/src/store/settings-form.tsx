import { ApiError, apiRequest, errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { useToast } from '@shared/ui/toast-context';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { Card, Failed, Heading, Loading, SuperAdminOnly } from '../operations/ui';
import { parseSettings, type Settings } from './api';

type Problems<T> = Partial<Record<keyof T, string | undefined>>;

interface Fields<T> {
  form: T;
  set: (change: Partial<T>) => void;
  problems: Problems<T>;
  settings: Settings;
}

interface Props<T> {
  title: string;
  part: 'general' | 'fees' | 'tax' | 'cities';
  intro?: string;
  toForm: (settings: Settings) => T;
  /** What is wrong, or what to send. */
  toBody: (form: T) => { problems: Problems<T> } | { body: object };
  children: (fields: Fields<T>) => ReactNode;
}

export function SettingsPage<T extends object>(props: Props<T>) {
  return (
    <SuperAdminOnly title={props.title}>
      <Heading>{props.title}</Heading>
      <Loaded {...props} />
    </SuperAdminOnly>
  );
}

function Loaded<T extends object>(props: Props<T>) {
  const settings = useQuery({
    queryKey: ['admin', 'settings', props.part],
    queryFn: ({ signal }) => apiRequest('/admin/settings', parseSettings, { signal }),
    // Never an old copy, and never a new one under what is being typed.
    gcTime: 0,
    staleTime: Infinity,
  });
  if (settings.isFetching) return <Loading what="settings" />;
  if (!settings.data) return <Failed error={settings.error} retry={() => void settings.refetch()} />;
  return <Form key={settings.dataUpdatedAt} {...props} settings={settings.data} reload={() => void settings.refetch()} />;
}

function Form<T extends object>({ title, part, intro, toForm, toBody, children, settings, reload }: Props<T> & { settings: Settings; reload: () => void }) {
  const toast = useToast();
  const [seen, setSeen] = useState(settings);
  const [form, setForm] = useState(() => toForm(settings));
  const [problems, setProblems] = useState<Problems<T>>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const element = useRef<HTMLFormElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(seen));
  const { blocker } = useUnsavedGuard(dirty);
  useEffect(() => {
    if (Object.keys(problems).length > 0) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (running.current) return;
    const result = toBody(form);
    setFailure(null);
    if ('problems' in result) {
      setProblems(result.problems);
      return;
    }
    setProblems({});
    running.current = true;
    setBusy(true);
    try {
      const saved = await apiRequest(`/admin/settings/${part}`, parseSettings, { method: 'PUT', body: { ...result.body, revision: seen.revision } });
      setSeen(saved);
      // What was typed while it was being saved stays.
      setForm((now) => (now === form ? toForm(saved) : now));
      toast('Saved. The store shows it now.');
    } catch (error) {
      setFailure(error);
    }
    running.current = false;
    setBusy(false);
  };
  const undo = () => {
    setForm(toForm(seen));
    setProblems({});
    setFailure(null);
  };
  return (
    <Card className="mt-5 max-w-3xl">
      {intro && <p className="mb-4 text-sm text-muted">{intro}</p>}
      <form ref={element} aria-label={title} noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
        {children({ form, set: (change) => setForm((now) => ({ ...now, ...change })), problems, settings: seen })}
        {failure !== null && (
          <div role="alert" className="text-danger">
            <p>{errorText(failure)}</p>
            {failure instanceof ApiError && failure.code === 'CONFLICT' && (
              <Button variant="secondary" className="mt-3" onClick={reload}>
                Load the latest and lose what I typed
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy}>
            Save
          </Button>
          {dirty && (
            <Button variant="secondary" onClick={undo}>
              Undo changes
            </Button>
          )}
        </div>
      </form>
      <UnsavedChangesModal blocker={blocker} />
    </Card>
  );
}
