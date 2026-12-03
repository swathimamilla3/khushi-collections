import { Badge } from '@shared/ui/Badge';
import { parseSubscriber, SUBSCRIBER_LABELS } from '../api/cms';
import { showDate } from '../operations/api';
import { type Column, ListPage, useIsSuperAdmin } from '../operations/ui';

const columns: readonly Column<ReturnType<typeof parseSubscriber>>[] = [
  { head: 'Email', cell: (s) => s.email },
  { head: 'Status', cell: (s) => <Badge tone={s.status === 'subscribed' ? 'gold' : 'muted'}>{SUBSCRIBER_LABELS[s.status]}</Badge> },
  { head: 'Confirmed', cell: (s) => (s.subscribedAt ? showDate(s.subscribedAt) : '–') },
  { head: 'Created', cell: (s) => (s.createdAt ? showDate(s.createdAt) : '–') },
];

export function NewsletterSubscribersPage() {
  const superAdmin = useIsSuperAdmin();
  return (
    <ListPage
      title="Newsletter Subscribers"
      what="subscribers"
      path="/admin/newsletter"
      parse={parseSubscriber}
      columns={columns}
      keyOf={(s) => s.id}
      searchLabel="Email starts with"
      choices={[{ name: 'status', label: 'Status', all: 'All statuses', options: SUBSCRIBER_LABELS }]}
      exportPath={superAdmin ? '/admin/exports/newsletter' : undefined}
    />
  );
}
