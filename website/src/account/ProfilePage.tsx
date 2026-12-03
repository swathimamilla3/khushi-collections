import { apiRequest, errorText, noContent } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useToast } from '@shared/ui/toast-context';
import { useState } from 'react';
import { useAccount } from './account-context';
import { type CodeSender, createCodeSender } from './code-sender';
import { CodeForm } from './CodeForm';
import { FocusFirst } from './FocusFirst';
import { showPhone } from './phone';
import { PhotoField } from './PhotoField';
import { ProfileForm } from './ProfileForm';
import { useSessionUpdate } from './session';
import { useWindow } from './window-context';

const card = 'rounded-3xl bg-white p-5 shadow-soft sm:p-8';

export function ProfilePage() {
  const { customer, leave } = useAccount();
  const toast = useToast();
  return (
    <div className="space-y-8">
      <section aria-labelledby="profile" className={card}>
        <h2 id="profile" className="mb-4 text-xl font-semibold">
          Profile
        </h2>
        <PhotoField customer={customer} />
        <div className="my-4">
          <Input label="Phone" value={showPhone(customer.phone)} readOnly hint="The phone number cannot be changed." />
        </div>
        <ProfileForm
          // Starts again when the sign-in window behind which it waited has set the first name.
          key={`${customer.phone} ${customer.name === ''}`}
          customer={customer}
          submitLabel="Save profile"
          onSaved={() => toast('Your profile was saved.')}
        />
      </section>
      <DeleteAccount phone={customer.phone} leave={leave} />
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
