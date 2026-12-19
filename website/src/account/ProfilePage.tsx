import { apiRequest, errorText, noContent } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { SafeImage } from '@shared/ui/SafeImage';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useToast } from '@shared/ui/toast-context';
import { MapPin, Pencil } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { Skeleton } from '@shared/ui/Skeleton';
import { paths } from '../route-map';
import { useAccount } from './account-context';
import { type Address, useAddresses } from './addresses';
import { type CodeSender, createCodeSender } from './code-sender';
import { CodeForm } from './CodeForm';
import { FocusFirst } from './FocusFirst';
import { showPhone } from './phone';
import { PhotoField } from './PhotoField';
import { ProfileForm } from './ProfileForm';
import { type Customer, useSessionUpdate } from './session';
import { useWindow } from './window-context';

const card = 'rounded-3xl bg-white p-5 shadow-soft sm:p-8';

export function ProfilePage() {
  const { customer, leave } = useAccount();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-8">
      <section aria-labelledby="profile" className={card}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="profile" className="text-xl font-semibold">
            Profile
          </h2>
          {!editing && (
            <Button variant="secondary" className="min-h-9 gap-1.5 px-4 py-1.5 text-sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden className="size-4" />
              Edit
            </Button>
          )}
        </div>
        {editing ? (
          <>
            <PhotoField customer={customer} />
            <div className="my-4">
              <Input label="Phone" value={showPhone(customer.phone)} readOnly hint="The phone number cannot be changed." />
            </div>
            <ProfileForm
              // Starts again when the sign-in window behind which it waited has set the first name.
              key={`${customer.phone} ${customer.name === ''}`}
              customer={customer}
              submitLabel="Save profile"
              onSaved={() => {
                toast('Your profile was saved.');
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          </>
        ) : (
          <ProfileView customer={customer} />
        )}
      </section>
      <AddressSummary phone={customer.phone} />
      <DeleteAccount phone={customer.phone} leave={leave} />
    </div>
  );
}

function AddressSummary({ phone }: { phone: string }) {
  const addresses = useAddresses(phone);
  const list = addresses.data ?? [];
  const primary: Address | undefined = list.find((a) => a.isDefault) ?? list[0];
  return (
    <section aria-labelledby="addresses-summary" className={card}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="addresses-summary" className="flex items-center gap-2 text-xl font-semibold">
          <MapPin aria-hidden className="size-5 text-brown" />
          Addresses
        </h2>
        <Link
          to={paths.addresses}
          className="inline-flex min-h-9 items-center rounded-full border border-button/30 bg-white px-4 text-sm font-medium text-button transition hover:bg-button/5"
        >
          {list.length > 0 ? 'Manage' : 'Add address'}
        </Link>
      </div>
      {addresses.isPending ? (
        <Skeleton className="h-20 w-full" />
      ) : primary ? (
        <div>
          <p className="font-medium wrap-anywhere">{primary.label || primary.recipient}</p>
          <p className="mt-1 whitespace-pre-line text-muted wrap-anywhere">
            {primary.label && `${primary.recipient}\n`}
            {`${primary.address}\n${primary.city}, ${primary.state} ${primary.pin}\n${showPhone(primary.phone)}`}
          </p>
          {list.length > 1 && (
            <p className="mt-2 text-sm text-muted">
              +{list.length - 1} more {list.length - 1 === 1 ? 'address' : 'addresses'} saved
            </p>
          )}
        </div>
      ) : (
        <p className="text-muted">No addresses yet. Add one to have it ready at checkout.</p>
      )}
    </section>
  );
}

function ProfileView({ customer }: { customer: Customer }) {
  const genderLabel = customer.gender ? customer.gender.charAt(0).toUpperCase() + customer.gender.slice(1) : null;
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-cream ring-1 ring-line">
          {customer.hasPhoto ? (
            <SafeImage src="/api/v1/account/photo" alt="Your profile" className="size-full object-cover" />
          ) : (
            <span aria-hidden className="text-xl font-semibold text-brown">
              {(customer.name.trim()[0] ?? '♥').toUpperCase()}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{customer.name || 'Add your name'}</p>
          <p className="truncate text-sm text-muted">{showPhone(customer.phone)}</p>
        </div>
      </div>
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <Detail label="Email">{customer.email || <span className="text-muted">Not added</span>}</Detail>
        <Detail label="Age">{customer.age ?? <span className="text-muted">Not added</span>}</Detail>
        <Detail label="Gender">{genderLabel ?? <span className="text-muted">Not added</span>}</Detail>
      </dl>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1 wrap-anywhere">{children}</dd>
    </div>
  );
}

interface DeletionProps {
  phone: string;
  leave: () => Promise<void>;
}

function DeleteAccount({ phone, leave }: DeletionProps) {
  const { show } = useWindow();
  return (
    <section aria-labelledby="delete-account" className={card}>
      <h2 id="delete-account" className="text-xl font-semibold">
        Delete account
      </h2>
      <p className="mt-2 mb-4 text-muted">
        Your profile, photo and addresses are removed for good. Records the law requires us to keep stay without your
        personal details.
      </p>
      <Button variant="secondary" onClick={() => show('Delete account', <DeletionFlow phone={phone} leave={leave} />)}>
        Delete my account
      </Button>
    </section>
  );
}

function DeletionFlow({ phone, leave }: DeletionProps) {
  const config = usePublicConfig();
  const update = useSessionUpdate();
  const toast = useToast();
  const { close } = useWindow();
  const [sent, setSent] = useState<{ sender: CodeSender; wait: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    const sender = createCodeSender(config.data?.signIn ?? { provider: 'none' }, phone, { path: '/account/deletion/otp' });
    if (!sender) {
      setError('This is unavailable at the moment. Please try again later.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setSent({ sender, wait: await sender.send() });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!sent) {
    return (
      <>
        <p>This cannot be undone. To confirm that it is you, we send a code to {showPhone(phone)}.</p>
        {error && (
          <p role="alert" className="mt-3 text-danger">
            {error}
          </p>
        )}
        <FocusFirst>
          <Button className="mt-5" loading={busy} onClick={() => void start()}>
            Send code
          </Button>
        </FocusFirst>
      </>
    );
  }
  const remove = async (code: string) => {
    try {
      await apiRequest('/account', noContent, { method: 'DELETE', body: await sent.sender.evidence(code) });
    } catch (err) {
      void update.check();
      throw err;
    }
    close();
    toast('Your account was deleted.');
    await leave();
  };
  return (
    <>
      <p className="mb-4">Enter the code we sent to {showPhone(phone)} to delete your account for good.</p>
      <CodeForm waitSeconds={sent.wait} submitLabel="Delete account" resend={() => sent.sender.send()} submit={remove} />
    </>
  );
}
