import { ApiError, apiRequest, errorText } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { useToast } from '@shared/ui/toast-context';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { parseRefundAnswer, type Payment, REFUND_LABELS } from './api';
import { useIsSuperAdmin } from './ui';

/** Only money that was received and is not on its way back already. */
const canRefund = (p: Payment) =>
  p.status === 'captured' && p.amount > p.amountRefunded && (p.refund === null || p.refund.status === 'failed');

export function RefundButton({ payment, order }: { payment: Payment; order: string | null }) {
  const allowed = useIsSuperAdmin();
  const client = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const running = useRef(false);
  if (!allowed || !canRefund(payment)) return null;

  const amount = payment.amount - payment.amountRefunded;
  const shown = formatMoney(amount, payment.currency);
  const refund = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem('');
    try {
      const path = `/admin/payments/${encodeURIComponent(payment.id)}/refund`;
      // What was seen goes along: repeating it after a lost answer cannot become another refund.
      const refunded = await apiRequest(path, parseRefundAnswer, { method: 'POST', body: { amount, attempt: payment.refund?.attempt ?? 0 } });
      if (refunded?.status === 'failed') toast('The payment provider refused the refund.', 'error');
      else toast(refunded ? `${REFUND_LABELS[refunded.status]}: ${shown}` : 'This money was already returned.');
      setOpen(false);
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status > 0 && error.status < 500
          ? errorText(error)
          : 'There was no clear answer. The refund may have been asked for. Trying again is safe: it is never made twice.',
      );
    }
    // Whatever happened, the page shows what the server knows now.
    await client.invalidateQueries({ queryKey: ['admin'] });
    running.current = false;
    setBusy(false);
  };
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setProblem('');
          setOpen(true);
        }}
      >
        {payment.refund ? 'Try the refund again' : 'Refund'}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Refund">
        <p>
          Return <strong>{shown}</strong> for {order ? 'order ' : 'payment '}
          <strong className="wrap-anywhere">{order ?? payment.id}</strong>? This cannot be undone.
        </p>
        {problem && (
          <p role="alert" className="mt-3 text-danger">
            {problem}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button loading={busy} onClick={() => void refund()}>
            Refund {shown}
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Keep the money
          </Button>
        </div>
      </Modal>
    </>
  );
}
