import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, useId } from 'react';
import { cx } from '../cx';

const control =
  'min-h-11 w-full border border-brown bg-white px-5 py-2 text-dark placeholder:text-muted aria-invalid:border-danger';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  leading?: ReactNode;
  leadingPadding?: string;
  /** An interactive adornment at the right edge (e.g. a show/hide password button). Input only. */
  trailing?: ReactNode;
  trailingPadding?: string;
}

function FieldFrame({ id, label, hint, error, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, { hint, error }: Pick<FieldProps, 'hint' | 'error'>) =>
  cx(hint && `${id}-hint`, error && `${id}-error`) || undefined;

export function Input({
  label,
  hint,
  error,
  leading,
  leadingPadding = 'pl-11',
  trailing,
  trailingPadding = 'pr-12',
  className,
  ...rest
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const field = (
    <input
      {...rest}
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, { hint, error })}
      className={cx(control, 'rounded-full', leading ? leadingPadding : undefined, trailing ? trailingPadding : undefined, className)}
    />
  );
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {leading || trailing ? (
        <div className="relative flex items-center">
          {leading && (
            <span aria-hidden className="pointer-events-none absolute left-4 flex items-center gap-1.5 text-muted">
              {leading}
            </span>
          )}
          {field}
          {trailing && <span className="absolute right-2 flex items-center">{trailing}</span>}
        </div>
      ) : (
        field
      )}
    </FieldFrame>
  );
}

export function Textarea({ label, hint, error, className, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea
        {...rest}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, error })}
        className={cx(control, 'rounded-3xl', className)}
      />
    </FieldFrame>
  );
}

interface SelectProps extends FieldProps, SelectHTMLAttributes<HTMLSelectElement> {
  options: readonly { value: string; label: string }[];
}

export function Select({
  label,
  hint,
  error,
  leading,
  leadingPadding = 'pl-11',
  options,
  className,
  ...rest
}: SelectProps) {
  const id = useId();
  const select = (
    <select
      {...rest}
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, { hint, error })}
      className={cx(control, 'rounded-full', leading ? leadingPadding : undefined, className)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {leading ? (
        <div className="relative flex items-center">
          <span aria-hidden className="pointer-events-none absolute left-4 flex items-center gap-1.5 text-muted">
            {leading}
          </span>
          {select}
        </div>
      ) : (
        select
      )}
    </FieldFrame>
  );
}

type ChoiceProps = { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

function Choice({ label, type, className, ...rest }: ChoiceProps & { type: 'checkbox' | 'radio' }) {
  return (
    <label className={cx('flex min-h-9 w-fit items-center gap-3', className)}>
      <input {...rest} type={type} className="size-5 shrink-0 accent-button" />
      <span>{label}</span>
    </label>
  );
}

export const Checkbox = (props: ChoiceProps) => <Choice {...props} type="checkbox" />;
export const Radio = (props: ChoiceProps) => <Choice {...props} type="radio" />;
