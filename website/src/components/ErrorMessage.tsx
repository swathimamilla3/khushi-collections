interface Props {
  title: string;
  message: string;
  actionLabel: string;
  onAction: () => void;
}

export function ErrorMessage({ title, message, actionLabel, onAction }: Props) {
  return (
    <div role="alert" className="mx-auto max-w-lg py-12 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-(--color-muted)">{message}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-6 cursor-pointer rounded-(--radius) bg-(--color-primary) px-5 py-3 text-(--color-on-primary)"
      >
        {actionLabel}
      </button>
    </div>
  );
}
