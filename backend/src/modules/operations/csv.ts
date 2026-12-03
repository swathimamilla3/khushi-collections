import type { Response } from 'express';

export type Cell = string | number | null;

/** Spreadsheets run a cell that starts like this as a formula. Also the full-width forms, and after blanks. */
const FORMULA = /^[\p{Z}\p{C}]*[=+\-@＝＋－＠]|^\p{Cc}/u;

/** Numbers are ours. Text is quoted, and shown as text whatever it holds. */
export function cell(value: Cell): string {
  if (value === null) return '""';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Paise as a plain number of rupees, without rounding errors. */
export const rupees = (paise: number) => Number((paise / 100).toFixed(2));

const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);
const ROWS_AT_ONCE = 200;

/** Writes as it reads and waits for slow readers, so the size does not matter. Stops reading when the browser leaves. */
export async function sendCsv(res: Response, name: string, head: readonly string[], rows: AsyncIterable<readonly Cell[]>): Promise<void> {
  const gone = new Promise<void>((resolve) => res.once('close', resolve));
  let text = `${head.map(cell).join(',')}\r\n`;
  let waiting = 0;
  let started = false;
  const write = async () => {
    if (!started) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
      // The mark at the start makes spreadsheets read it as UTF-8.
      text = BYTE_ORDER_MARK + text;
      started = true;
    }
    const goesOn = res.write(text);
    text = '';
    waiting = 0;
    if (!goesOn && !res.destroyed) await Promise.race([new Promise<void>((resolve) => res.once('drain', resolve)), gone]);
  };
  try {
    for await (const row of rows) {
      if (res.destroyed) return;
      text += `${row.map(cell).join(',')}\r\n`;
      if ((waiting += 1) >= ROWS_AT_ONCE) await write();
    }
    await write();
    res.end();
  } catch (error) {
    if (!started) throw error;
    // Part of it is already sent: the download must fail instead of looking complete.
    res.req.log.error({ err: error }, 'export failed');
    res.destroy();
  }
}
