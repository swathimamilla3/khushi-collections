import { errorText } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useState } from 'react';
import { useAccount } from './account-context';
import { AddressForm } from './AddressForm';
import { type Address, useAddresses, useRemoveAddress, useSaveAddress } from './addresses';
import { showPhone } from './phone';

export function AddressesPage() {
  const { customer } = useAccount();
  const config = usePublicConfig();
  const addresses = useAddresses(customer.phone);
  const makeDefault = useSaveAddress(customer.phone);
  const remove = useRemoveAddress(customer.phone);
  const toast = useToast();
  // "new", or the address being edited.
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [removing, setRemoving] = useState<Address | null>(null);
  const add = <Button onClick={() => setEditing('new')}>Add address</Button>;

  const body = () => {
    if (addresses.data) {
      if (addresses.data.length === 0) {
        return <EmptyState title="No addresses yet" message="Add one to have it ready at checkout." action={add} />;
      }
      return (
        <ul className="grid gap-4 md:grid-cols-2">
          {addresses.data.map((address) => (
            <li key={address.id} className="flex flex-col rounded-3xl bg-white p-5 shadow-soft">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold wrap-anywhere">{address.label || address.recipient}</h3>
                {address.isDefault && <Badge>Default</Badge>}
              </div>
              <p className="mt-2 flex-1 whitespace-pre-line wrap-anywhere">
                {address.label && `${address.recipient}\n`}
                {`${address.address}\n${address.city}, ${address.state} ${address.pin}\n${showPhone(address.phone)}`}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="secondary" aria-label={`Edit ${address.label || address.recipient}`} onClick={() => setEditing(address)}>
                  Edit
                </Button>
                <Button variant="secondary" aria-label={`Remove ${address.label || address.recipient}`} onClick={() => setRemoving(address)}>
                  Remove
                </Button>
                {!address.isDefault && (
                  <Button
                    variant="secondary"
                    disabled={makeDefault.isPending}
                    aria-label={`Make ${address.label || address.recipient} the default`}
                    onClick={() => {
                      const { id, ...input } = address;
                      makeDefault.mutate(
                        { id, input: { ...input, isDefault: true } },
                        { onError: (error) => toast(errorText(error), 'error') },
                      );
                    }}
                  >
                    Make default
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      );
    }
    if (addresses.isError) {
      return (
        <ErrorState
          title="Your addresses could not be loaded"
          message="Please try again."
          actionLabel="Try again"
          onAction={() => void addresses.refetch()}
        />
      );
    }
    return (
      <div role="status" aria-label="Loading addresses" className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
      </div>
    );
  };

  return (
    <section aria-labelledby="addresses">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="addresses" className="text-xl font-semibold">
          Addresses
        </h2>
        {(addresses.data?.length ?? 0) > 0 && add}
      </div>
      {body()}
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add address' : 'Edit address'}
      >
        <AddressForm
          customer={customer}
          address={editing === 'new' ? null : editing}
          canLocate={config.data?.canLocate ?? false}
          onSaved={() => {
            setEditing(null);
            toast('The address was saved.');
          }}
        />
      </Modal>
      <Modal
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          remove.reset();
        }}
        title="Remove address"
      >
        <p>Remove the address {removing?.label || removing?.recipient}?</p>
        {remove.isError && (
          <p role="alert" className="mt-3 text-danger">
            {errorText(remove.error)}
          </p>
        )}
        <Button
          className="mt-5"
          loading={remove.isPending}
          onClick={() => {
            if (!removing) return;
            remove.mutate(removing.id, {
              onSuccess: () => {
                setRemoving(null);
                toast('The address was removed.');
              },
            });
          }}
        >
          Remove address
        </Button>
      </Modal>
    </section>
  );
}
