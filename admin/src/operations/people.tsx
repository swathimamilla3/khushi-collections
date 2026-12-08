import { apiRequest, errorText, noContent } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { Input, Select } from '@shared/ui/Field';
import { useToast } from '@shared/ui/toast-context';
import { cx } from '@shared/cx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { NavLink } from 'react-router';
import {
  type Administrator, type CustomerRow, parseAdministrator, parseAdministrators, parseCustomer, parseInvited, type Role, ROLE_LABELS, showDate,
} from './api';
import { Card, type Column, Failed, Heading, ListPage, Loading, SuperAdminOnly, Table, useIsSuperAdmin } from './ui';

function Tabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    cx('flex min-h-11 items-center rounded-full px-5', isActive ? 'bg-button text-white' : 'border border-admin-line bg-white');
  if (!useIsSuperAdmin()) return null;
  return (
    <nav aria-label="People" className="mt-4 flex flex-wrap gap-2">
      <NavLink end to="/customers" className={tab}>
        Customers
      </NavLink>
      <NavLink to="/customers/administrators" className={tab}>
        Administrators
      </NavLink>
    </nav>
  );
}

interface ConfirmProps {
  label: string;
  title: string;
  children: ReactNode;
  confirm: string;
  work: () => Promise<unknown>;
  done: string;
}

/** Asks first, runs once, and shows what the server knows afterwards. */
export function ConfirmButton(props: ConfirmProps) {
  const client = useQueryClient();
  const toast = useToast();
  // As it was when it was asked: what loads behind the question does not change what is confirmed.
  const [asked, setAsked] = useState<ConfirmProps | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const running = useRef(false);
  const run = async () => {
    if (running.current || !asked) return;
    running.current = true;
    setBusy(true);
    setProblem('');
    try {
      await asked.work();
      toast(asked.done);
      setAsked(null);
    } catch (error) {
      setProblem(errorText(error));
    }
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
          setAsked(props);
        }}
      >
        {props.label}
      </Button>
      <Modal open={asked !== null} onClose={() => setAsked(null)} title={(asked ?? props).title}>
        {asked?.children}
        {problem && (
          <p role="alert" className="mt-3 text-danger">
            {problem}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button loading={busy} onClick={() => void run()}>
            {asked?.confirm}
          </Button>
          <Button variant="secondary" onClick={() => setAsked(null)}>
            Back
          </Button>
        </div>
      </Modal>
    </>
  );
}

const blockColumn: Column<CustomerRow> = {
  head: 'Access',
  cell: (c) => (
    <ConfirmButton
      label={c.blocked ? 'Unblock' : 'Block'}
      title={c.blocked ? 'Unblock customer' : 'Block customer'}
      confirm={c.blocked ? 'Unblock' : 'Block'}
      done={c.blocked ? 'The customer can sign in again.' : 'The customer is blocked.'}
      work={() => apiRequest(`/admin/customers/${c.id}/blocked`, noContent, { method: 'PUT', body: { blocked: !c.blocked } })}
    >
      <p>
        {c.blocked ? 'Allow ' : 'Block '}
        <strong className="wrap-anywhere">{c.name || c.phone}</strong>
        {c.blocked ? ' to sign in again?' : '? They are signed out everywhere at once.'}
      </p>
    </ConfirmButton>
  ),
};

const customerColumns: readonly Column<CustomerRow>[] = [
  { head: 'Name', cell: (c) => c.name || '–' },
  { head: 'Phone', cell: (c) => c.phone },
  { head: 'Joined', cell: (c) => showDate(c.joined) },
  { head: 'Orders', right: true, cell: (c) => c.orders },
  { head: 'Role', cell: () => 'Customer' },
  { head: 'State', cell: (c) => <Badge tone={c.blocked ? 'dark' : 'muted'}>{c.blocked ? 'Blocked' : 'Active'}</Badge> },
];
const withBlock = [...customerColumns, blockColumn];

export function CustomersPage() {
  const superAdmin = useIsSuperAdmin();
  return (
    <ListPage
      title="Customers"
      what="customers"
      path="/admin/customers"
      parse={parseCustomer}
      columns={superAdmin ? withBlock : customerColumns}
      keyOf={(c) => c.id}
      searchLabel="Phone or name"
      choices={[{ name: 'blocked', label: 'State', all: 'All states', options: { no: 'Active', yes: 'Blocked' } }]}
      above={<Tabs />}
    />
  );
}

// --- Administrators ---

function change(admin: Administrator, to: Partial<Pick<Administrator, 'role' | 'active'>>) {
  const seen = { role: admin.role, active: admin.active };
  return apiRequest(`/admin/administrators/${admin.id}`, parseAdministrator, { method: 'PUT', body: { to: { ...seen, ...to }, seen } });
}

const administratorColumns: readonly Column<Administrator>[] = [
  { head: 'Name', cell: (a) => a.name },
  { head: 'Email', cell: (a) => a.email },
  { head: 'Role', cell: (a) => ROLE_LABELS[a.role] },
  { head: 'State', cell: (a) => <Badge tone={a.active ? 'muted' : 'dark'}>{a.active ? 'Active' : 'Blocked'}</Badge> },
  {
    head: 'Change',
    cell: (a) => {
      const other: Role = a.role === 'staff' ? 'super-admin' : 'staff';
      return (
        <div className="flex flex-wrap items-center gap-2">
          <ConfirmButton
            label={`Make ${ROLE_LABELS[other].toLowerCase()}`}
            title="Change role"
            confirm="Change role"
            done="The role was changed."
            work={() => change(a, { role: other })}
          >
            <p>
              Make <strong className="wrap-anywhere">{a.name}</strong> {ROLE_LABELS[other].toLowerCase()}?
            </p>
          </ConfirmButton>
          <ConfirmButton
            label={a.active ? 'Block' : 'Unblock'}
            title={a.active ? 'Block administrator' : 'Unblock administrator'}
            confirm={a.active ? 'Block' : 'Unblock'}
            done={a.active ? 'The administrator is blocked.' : 'The administrator can sign in again.'}
            work={() => change(a, { active: !a.active })}
          >
            <p>
              {a.active ? 'Block ' : 'Allow '}
              <strong className="wrap-anywhere">{a.name}</strong>
              {a.active ? '? They are signed out everywhere at once.' : ' to sign in again?'}
            </p>
          </ConfirmButton>
        </div>
      );
    },
  },
];

export function AdministratorsPage() {
  return (
    <SuperAdminOnly title="Administrators">
      <Administrators />
    </SuperAdminOnly>
  );
}

function Administrators() {
  const list = useQuery({
    queryKey: ['admin', 'administrators'],
    queryFn: ({ signal }) => apiRequest('/admin/administrators', parseAdministrators, { signal }),
  });
  return (
    <>
      <Heading>Administrators</Heading>
      <Tabs />
      <Invite />
      <div className="mt-5">
        {list.data ? (
          <Table label="Administrators" columns={administratorColumns} rows={list.data} keyOf={(a) => a.id} startIndex={0} />
        ) : list.isError ? (
          <Failed error={list.error} retry={() => void list.refetch()} />
        ) : (
          <Loading what="administrators" />
        )}
      </div>
    </>
  );
}

function Invite() {
  const client = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('staff');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!name.trim() || !email.trim()) {
      setProblem('Enter a name and an email');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const body = { name: name.trim(), email: email.trim(), role };
      const invited = await apiRequest('/admin/administrators', parseInvited, { method: 'POST', body });
      if (invited) toast('Added. A link to choose a password is on its way.');
      else toast('Added, but the email could not be sent. They can use "Forgot password?".', 'error');
      setName('');
      setEmail('');
    } catch (error) {
      setProblem(errorText(error));
    }
    await client.invalidateQueries({ queryKey: ['admin', 'administrators'] });
    setBusy(false);
  };
  return (
    <Card className="mt-5">
      <h2 className="font-semibold">Add an administrator</h2>
      <p className="text-sm text-muted">They get an email with a link to choose their password.</p>
      <form noValidate onSubmit={(event) => void submit(event)} className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <Input label="Name" maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <Input label="Email" type="email" maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="min-w-0 basis-44">
          <Select
            label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value === 'super-admin' ? 'super-admin' : 'staff')}
            options={[{ value: 'staff', label: ROLE_LABELS.staff }, { value: 'super-admin', label: ROLE_LABELS['super-admin'] }]}
          />
        </div>
        <Button type="submit" loading={busy}>
          Add
        </Button>
      </form>
      {problem && (
        <p role="alert" className="mt-3 text-danger">
          {problem}
        </p>
      )}
    </Card>
  );
}
