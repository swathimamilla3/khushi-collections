import { readFileSync } from 'node:fs';
import { formatMoney } from '@shared/money';
import { Modal } from '@shared/ui/Dialog';
import { pageWindow } from '@shared/ui/page-window';
import { Price } from '@shared/ui/Price';
import { ToastProvider } from '@shared/ui/Toast';
import { useToast } from '@shared/ui/toast-context';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fitCount } from '../src/layout/fit-count';

describe('formatMoney', () => {
  it.each([
    [0, '₹0'],
    [49900, '₹499'],
    [129950, '₹1,299.50'],
    [12345600, '₹1,23,456'],
    [-5000, '-₹50'],
  ])('%i paise is %s', (paise, text) => expect(formatMoney(paise)).toBe(text));

  it('rejects fractions of a paisa', () => expect(() => formatMoney(1.5)).toThrow(RangeError));
  it('handles currencies without minor units', () => expect(formatMoney(500, 'JPY')).toBe('JP¥500'));
});

describe('Price', () => {
  it('never shows a saving that is not there', () => {
    render(<Price price={100000} mrp={100000} />);
    expect(screen.queryByText(/off/)).toBeNull();
  });

  it('rounds the saving down', () => {
    render(<Price price={66700} mrp={100000} />);
    expect(screen.getByText('33% off')).toBeTruthy();
  });
});

describe('pageWindow', () => {
  it.each([
    [1, 1, [1]],
    [1, 10, [1, 2, 'gap', 10]],
    [5, 10, [1, 'gap', 4, 5, 6, 'gap', 10]],
    [10, 10, [1, 'gap', 9, 10]],
    [2, 3, [1, 2, 3]],
  ])('page %i of %i', (page, count, expected) => expect(pageWindow(page, count)).toEqual(expected));
});

describe('fitCount', () => {
  it('shows everything when it fits exactly', () => expect(fitCount([50, 50], 110, 40, 10)).toBe(2));
  it('leaves room for More', () => expect(fitCount([50, 50, 50], 160, 40, 10)).toBe(2));
  it('can hide everything', () => expect(fitCount([200], 100, 40, 10)).toBe(0));
});

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Example">
        <button type="button">Last</button>
      </Modal>
    </>
  );
}

describe('dialogs', () => {
  it('wrap focus and return it on close', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const opener = screen.getByText('Open');
    await user.click(opener);
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByText('Last');
    last.focus();
    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);
    await user.click(close);
    expect(document.activeElement).toBe(opener);
    expect(screen.queryByText('Example')).toBeNull();
  });

  it('close when the browser reports Escape', async () => {
    render(<ModalHarness />);
    await userEvent.click(screen.getByText('Open'));
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByText('Example')).toBeNull();
    expect(document.activeElement).toBe(screen.getByText('Open'));
  });
});

function ToastHarness() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast('It failed', 'error')}>
      Go
    </button>
  );
}

it('toasts are announced and can be dismissed', async () => {
  render(<ToastProvider><ToastHarness /></ToastProvider>);
  await userEvent.click(screen.getByText('Go'));
  expect(screen.getByRole('status').textContent).toContain('It failed');
  await userEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
  expect(screen.getByRole('status').textContent).toBe('');
});

describe('contrast', () => {
  const css = readFileSync('src/shared/styles.css', 'utf8');
  const luminance = (name: string) => {
    const hex = new RegExp(`--color-${name}: #([0-9a-f]{6})`).exec(css)?.[1];
    if (!hex) throw new Error(`No colour ${name}`);
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it.each([
    ['dark', 'cream'], ['dark', 'white'], ['dark', 'line'], ['muted', 'cream'], ['muted', 'white'],
    ['brown', 'cream'], ['brown', 'white'], ['button', 'cream'], ['button', 'line'], ['button', 'white'],
    ['footer', 'gold'], ['footer', 'line'], ['gold', 'footer'], ['line', 'footer'], ['white', 'danger'],
    ['white', 'success'], ['danger', 'cream'], ['success', 'white'], ['success', 'cream'],
    ['navy-muted', 'navy'], ['white', 'brown'], ['dark', 'admin-page'], ['danger', 'white'],
  ])('%s text on %s meets WCAG AA', (text, background) => {
    const [low, high] = [luminance(text), luminance(background)].sort((a, b) => a - b) as [number, number];
    expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
