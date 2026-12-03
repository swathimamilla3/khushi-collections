import { apiRequest, noContent } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Checkbox, Input, Select } from '@shared/ui/Field';
import { useState } from 'react';
import { showTime } from '../operations/api';
import { ConfirmButton } from '../operations/people';
import { type Column, ListPage, SuperAdminOnly } from '../operations/ui';
import { type Coupon, COUPON_STATES, fromIndia, hundredths, parseCoupon, toIndia, typedHundredths } from './api';
import { EditDialog } from './EditDialog';

const MAX = 1_000_000_000;
const worth = (c: Coupon) => (c.kind === 'percentage' ? `${c.value / 100}%` : formatMoney(c.value));

export function CouponsPage() {
  return (
    <SuperAdminOnly title="Coupons">
      <Coupons />
    </SuperAdminOnly>
  );
}

function Coupons() {
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const columns: readonly Column<Coupon>[] = [
    { head: 'Code', cell: (c) => <span className="font-semibold">{c.code}</span> },
    { head: 'Discount', right: true, cell: worth },
    { head: 'Smallest order', right: true, cell: (c) => (c.minOrder > 0 ? formatMoney(c.minOrder) : '–') },
    { head: 'Uses', right: true, cell: (c) => (c.maxUses === null ? c.uses : `${c.uses} of ${c.maxUses}`) },
    { head: 'Starts', cell: (c) => showTime(c.startsAt) },
    { head: 'Ends', cell: (c) => (c.endsAt ? showTime(c.endsAt) : '–') },
    {
      head: 'For',
      cell: (c) => `${c.audience === 'welcome' ? 'Once per customer' : 'Everyone'}${c.listed ? ', shown in the cart' : ''}`,
    },
    { head: 'State', cell: (c) => <Badge tone={c.state === 'working' ? 'gold' : 'muted'}>{COUPON_STATES[c.state]}</Badge> },
    {
      head: 'Change',
      cell: (c) => (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" aria-label={`Edit ${c.code}`} onClick={() => setEditing(c)}>
            Edit
          </Button>
          <ConfirmButton
            label="Delete"
            title="Delete coupon"
            confirm="Delete"
            done="The coupon was deleted."
            work={() => apiRequest(`/admin/coupons/${c.id}?revision=${c.revision}`, noContent, { method: 'DELETE' })}
          >
            <p>
              Delete <strong className="wrap-anywhere">{c.code}</strong>? A coupon that orders use can only be disabled.
            </p>
          </ConfirmButton>
        </div>
      ),
    },
  ];
  return (
    <>
      <ListPage
        title="Coupons"
        what="coupons"
        path="/admin/coupons"
        parse={parseCoupon}
        columns={columns}
        keyOf={(c) => c.id}
        searchLabel="Start of the code"
        choices={[{ name: 'state', label: 'State', all: 'All states', options: COUPON_STATES }]}
        above={
          <div className="mt-4">
            <Button onClick={() => setEditing('new')}>Add coupon</Button>
          </div>
        }
      />
      {editing && <CouponDialog coupon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const whole = (raw: string) => (/^[1-9]\d{0,8}$/.test(raw.trim()) ? Number(raw) : null);

const toForm = (c: Coupon | null) => ({
  code: c?.code ?? '',
  description: c?.description ?? '',
  kind: c?.kind ?? 'percentage',
  value: c ? typedHundredths(c.value) : '',
  minOrder: c ? typedHundredths(c.minOrder) : '0',
  maxUses: c?.maxUses ? String(c.maxUses) : '',
  startsAt: toIndia(c?.startsAt ?? new Date().toISOString()),
  endsAt: c?.endsAt ? toIndia(c.endsAt) : '',
  active: c?.active ?? true,
  audience: c?.audience ?? 'regular',
  listed: c?.listed ?? false,
});
type CouponForm = ReturnType<typeof toForm>;

function problemsIn(f: CouponForm, isNew: boolean) {
  const start = fromIndia(f.startsAt);
  const end = f.endsAt ? fromIndia(f.endsAt) : null;
  const value = hundredths(f.value, f.kind === 'percentage' ? 10_000 : MAX);
  return {
    code: isNew && !/^[A-Z0-9][A-Z0-9_-]{2,29}$/.test(f.code.trim()) ? 'Enter 3 to 30 letters, digits, dashes or underscores' : undefined,
    value: value ? undefined : f.kind === 'percentage' ? 'Enter a percentage up to 100' : 'Enter an amount such as 100',
    minOrder: hundredths(f.minOrder, MAX) === null ? 'Enter an amount; 0 is no minimum' : undefined,
    maxUses: f.maxUses.trim() && whole(f.maxUses) === null ? 'Enter a whole number, or nothing' : undefined,
    startsAt: start ? undefined : 'Enter a date and time',
    endsAt: f.endsAt && !end ? 'Enter a date and time, or nothing' : start && end && end <= start ? 'The end must be after the start' : undefined,
  };
}

function save(coupon: Coupon | null, { code, audience, ...f }: CouponForm) {
  // Seconds are not shown; a time that was not changed stays as exact as it was.
  const time = (typed: string, before: string | null | undefined) => (before && typed === toIndia(before) ? before : fromIndia(typed));
  const body = {
    ...f,
    value: hundredths(f.value, MAX),
    minOrder: hundredths(f.minOrder, MAX),
    maxUses: f.maxUses.trim() ? whole(f.maxUses) : null,
    startsAt: time(f.startsAt, coupon?.startsAt),
    endsAt: f.endsAt ? time(f.endsAt, coupon?.endsAt) : null,
  };
  return coupon
    ? apiRequest(`/admin/coupons/${coupon.id}`, parseCoupon, { method: 'PUT', body: { ...body, revision: coupon.revision } })
    : apiRequest('/admin/coupons', parseCoupon, { method: 'POST', body: { ...body, code: code.trim(), audience } });
}

function CouponDialog({ coupon, onClose }: { coupon: Coupon | null; onClose: () => void }) {
  return (
    <EditDialog
      title={coupon ? `Edit ${coupon.code}` : 'Add coupon'}
      onClose={onClose}
      start={toForm(coupon)}
      check={(f) => problemsIn(f, coupon === null)}
      save={(f) => save(coupon, f)}
    >
      {({ form, set, problems }) => (
        <>
          {coupon ? (
            <p className="text-sm text-muted">
              Used {coupon.uses === 1 ? 'once' : `${coupon.uses} times`}. The code and who may use it stay as they are.
            </p>
          ) : (
            <>
              <Input label="Code" maxLength={30} autoComplete="off" value={form.code} error={problems.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} />
              <Select
                label="For"
                value={form.audience}
                onChange={(e) => set({ audience: e.target.value === 'welcome' ? 'welcome' : 'regular' })}
                options={[{ value: 'regular', label: 'Everyone' }, { value: 'welcome', label: 'Once per customer' }]}
              />
            </>
          )}
          <Input label="Description (optional)" maxLength={160} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          <Select
            label="Kind"
            value={form.kind}
            onChange={(e) => set({ kind: e.target.value === 'fixed' ? 'fixed' : 'percentage' })}
            options={[{ value: 'percentage', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }]}
          />
          <Input
            label={form.kind === 'percentage' ? 'Discount in percent' : 'Discount in rupees'}
            inputMode="decimal"
            maxLength={12}
            value={form.value}
            error={problems.value}
            onChange={(e) => set({ value: e.target.value })}
          />
          <Input label="Smallest order, in rupees" inputMode="decimal" maxLength={12} value={form.minOrder} error={problems.minOrder} onChange={(e) => set({ minOrder: e.target.value })} />
          <Input label="Uses in all (optional)" hint="Empty for no limit" inputMode="numeric" maxLength={9} value={form.maxUses} error={problems.maxUses} onChange={(e) => set({ maxUses: e.target.value })} />
          <Input label="Starts (India time)" type="datetime-local" value={form.startsAt} error={problems.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
          <Input label="Ends (India time, optional)" type="datetime-local" value={form.endsAt} error={problems.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
          <Checkbox label="Active" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
          <Checkbox label="Show it in the cart" checked={form.listed} onChange={(e) => set({ listed: e.target.checked })} />
        </>
      )}
    </EditDialog>
  );
}
