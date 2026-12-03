import { cx } from '@shared/cx';
import { useId } from 'react';
import type { Option } from './variants';

interface Props {
  title: string;
  options: readonly Option[];
  onChoose: (key: string) => void;
}

export function OptionGroup({ title, options, onChoose }: Props) {
  const name = useId();
  if (options.length === 0) return null;
  const selected = options.find((o) => o.selected);
  return (
    <fieldset className="mt-6">
      <legend className="mb-2">
        <span className="font-semibold">{title}</span>
        {selected && <span className="text-muted">: {selected.label}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.key}
            className={cx(
              'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-1 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
              option.selected ? 'border-button bg-button text-white' : 'border-brown bg-white',
              option.available ? 'cursor-pointer' : 'cursor-not-allowed border-dashed',
              !option.available && !option.selected && 'text-muted line-through',
            )}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={option.selected}
              disabled={!option.available}
              onChange={() => onChoose(option.key)}
            />
            {option.hex && (
              <span
                aria-hidden
                className="size-5 rounded-full border border-line"
                style={{ backgroundColor: option.hex }}
              />
            )}
            {option.label}
            {!option.available && <span className="sr-only"> (unavailable)</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
