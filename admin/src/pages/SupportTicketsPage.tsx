import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select, Textarea } from '@shared/ui/Field';
import { Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  type AdminTicketItem,
  fetchAdminTickets,
  type TicketStatus,
  updateAdminTicket,
} from '../api/support';

const STATUS_TONE: Record<TicketStatus, 'gold' | 'dark' | 'muted'> = {
  open: 'gold',
  'in-progress': 'muted',
  resolved: 'dark',
  closed: 'dark',
};

const TICKET_STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
] as const;

export function SupportTicketsPage() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const client = useQueryClient();

  const status = params.get('status') ?? '';
  const search = params.get('search') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [selected, setSelected] = useState<AdminTicketItem | null>(null);
  const [editStatus, setEditStatus] = useState<TicketStatus>('open');
  const [editNote, setEditNote] = useState('');
  const [saveError, setSaveError] = useState('');

  const query = useQuery({
    queryKey: ['admin-tickets', { status, search, page }],
    queryFn: ({ signal }) =>
      fetchAdminTickets(
        {
          ...(status ? { status } : {}),
          ...(search ? { search } : {}),
          page,
        },
        signal,
      ),
  });

  const updateMutation = useMutation({
    mutationFn: () => updateAdminTicket(selected!.id, { status: editStatus, adminNote: editNote.trim() }),
    onSuccess: () => {
      setSelected(null);
      setSaveError('');
      void client.invalidateQueries({ queryKey: ['admin-tickets'] });
      toast('Ticket updated.', 'success');
    },
    onError: (err) => setSaveError(errorText(err)),
  });

  const openTicket = (ticket: AdminTicketItem) => {
    setSelected(ticket);
    setEditStatus(ticket.status);
    setEditNote(ticket.adminNote);
    setSaveError('');
  };

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(params);
    if (draftSearch.trim()) next.set('search', draftSearch.trim());
    else next.delete('search');
    next.delete('page');
    setParams(next);
  };

  const hrefFor = (nextPage: number) => {
    const sp = new URLSearchParams(params);
    if (nextPage <= 1) sp.delete('page');
    else sp.set('page', String(nextPage));
    const qs = sp.toString();
    return qs ? `/support?${qs}` : '/support';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Support Tickets</h1>
      </div>

      <form onSubmit={applySearch} className="flex flex-wrap items-end gap-4 rounded-2xl border border-admin-line bg-white p-4">
        <div className="w-full sm:w-48">
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) next.set('status', e.target.value);
              else next.delete('status');
              next.delete('page');
              setParams(next);
            }}
            options={[{ value: '', label: 'All statuses' }, ...TICKET_STATUS_OPTIONS]}
          />
        </div>
        <div className="min-w-0 flex-1">
          <Input
            label="Search"
            placeholder="Ticket #, name, email, subject"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
        </div>
        <Button type="submit">Search</Button>
      </form>

      {query.isPending ? (
        <div aria-busy="true" aria-label="Loading tickets" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load tickets"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState title="No support tickets" message="No tickets match this filter." />
        </div>
      ) : (
        <div className="space-y-3">
          {query.data.items.map((ticket, i) => (
            <article key={ticket.id} className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-admin-line bg-white p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted tabular-nums">{(query.data.page - 1) * 20 + i + 1}.</span>
                  <span className="text-xs font-semibold text-muted">{ticket.ticketNumber}</span>
                  <Badge tone={STATUS_TONE[ticket.status]}>{ticket.status}</Badge>
                </div>
                <h2 className="font-semibold">{ticket.subject}</h2>
                <p className="text-xs text-muted">
                  {ticket.name} {ticket.email ? `(${ticket.email})` : ''} ·{' '}
                  {new Date(ticket.createdAt).toLocaleDateString('en-IN')}
                </p>
              </div>
              <Button variant="secondary" onClick={() => openTicket(ticket)}>
                View & update
              </Button>
            </article>
          ))}
          <Pagination page={query.data.page} pageCount={query.data.pageCount} hrefFor={hrefFor} />
        </div>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.ticketNumber}: ${selected.subject}` : 'Ticket'}
      >
        {selected && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1 text-sm">
              <p className="font-semibold">{selected.name}</p>
              {selected.email && <p className="text-muted">{selected.email}</p>}
              {selected.phone && <p className="text-muted">{selected.phone}</p>}
            </div>
            <div className="rounded-xl border border-admin-line bg-admin-page/50 p-3 text-sm whitespace-pre-line">
              {selected.message}
            </div>
            <Select
              label="Status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as TicketStatus)}
              options={TICKET_STATUS_OPTIONS}
            />
            <Textarea
              label="Internal admin note"
              rows={3}
              maxLength={1000}
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
            />
            {saveError && (
              <p role="alert" className="text-sm text-danger">
                {saveError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save ticket
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
