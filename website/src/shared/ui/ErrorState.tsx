import { Button } from './Button';

interface Props {
  title: string;
  message: string;
  actionLabel: string;
  onAction: () => void;
}

export function ErrorState({ title, message, actionLabel, onAction }: Props) {
  return (
    <div role="alert" className="mx-auto max-w-lg py-12 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted">{message}</p>
      <Button onClick={onAction} className="mt-6">
        {actionLabel}
      </Button>
    </div>
  );
}
