import { Button } from '@shared/ui/Button';
import { Textarea } from '@shared/ui/Field';
import { useLayoutEffect, useRef } from 'react';

interface Props {
  label: string;
  rows: number;
  maxLength: number;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
}

/** What replaces the selected text, and the part of it that is selected next. */
type Change = (selected: string) => { text: string; from: number; to: number };

const around = (open: string, close: string, sample: string): Change => (selected) => {
  const inner = selected || sample;
  return { text: open + inner + close, from: open.length, to: open.length + inner.length };
};

const TOOLS: readonly [string, Change][] = [
  ['Bold', around('<strong>', '</strong>', 'bold text')],
  ['Heading', around('<h2>', '</h2>', 'Heading')],
  ['Paragraph', around('<p>', '</p>', 'Text')],
  [
    'List',
    (selected) => {
      const items = (selected || 'First\nSecond').split('\n').map((l) => l.trim()).filter(Boolean);
      const text = `<ul>\n${items.map((i) => `  <li>${i}</li>`).join('\n')}\n</ul>`;
      return { text, from: text.length, to: text.length };
    },
  ],
  [
    'Link',
    (selected) => {
      const open = '<a href="';
      const address = 'https://';
      return { text: `${open}${address}">${selected || 'link text'}</a>`, from: open.length, to: open.length + address.length };
    },
  ],
];

/** Text with a few tags. The server removes every other tag. */
export function HtmlField({ label, value, onChange, ...rest }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const next = useRef<[number, number] | null>(null);
  const area = () => frame.current?.querySelector('textarea');
  useLayoutEffect(() => {
    if (!next.current) return;
    const field = area();
    field?.focus();
    field?.setSelectionRange(...next.current);
    next.current = null;
  }, [value]);

  const apply = (change: Change) => {
    const field = area();
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const { text, from, to } = change(value.slice(start, end));
    const changed = value.slice(0, start) + text + value.slice(end);
    if (changed.length > rest.maxLength) return;
    next.current = [start + from, start + to];
    onChange(changed);
  };

  return (
    <div ref={frame}>
      <div role="group" aria-label={`Format: ${label}`} className="mb-2 flex flex-wrap gap-2">
        {TOOLS.map(([name, change]) => (
          <Button key={name} variant="secondary" onClick={() => apply(change)}>
            {name}
          </Button>
        ))}
      </div>
      <Textarea
        {...rest}
        label={label}
        hint="Tags that work: p, br, strong, em, u, h2, h3, h4, ul, ol, li, blockquote, a, hr. Every other tag is removed when you save."
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="font-mono text-sm"
      />
    </div>
  );
}
