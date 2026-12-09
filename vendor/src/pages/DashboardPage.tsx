import { buttonClass } from '@shared/ui/Button';
import { Clock, PackagePlus, ShieldCheck, Store as StoreIcon } from 'lucide-react';
import { Link } from 'react-router';
import type { Store } from '../api/store';
import { useVendorSession } from '../session';

function StatusBanner({ store }: { store: Store }) {
  if (store.status === 'approved') {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="font-semibold">Your store is approved</p>
          <p className="text-sm">You can add products. Active products appear on the shop.</p>
        </div>
      </div>
    );
  }
  if (store.status === 'suspended') {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-4 text-danger">
        <Clock aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="font-semibold">Your store is suspended</p>
          <p className="text-sm">{store.statusNote || 'Please contact the admin team to restore your store.'}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
      <Clock aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="font-semibold">Waiting for approval</p>
        <p className="text-sm">An admin is reviewing your store. You can set up your store profile now; product uploads unlock once approved.</p>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const session = useVendorSession();
  const store = session.data?.store;
  if (!store) return null;
  const approved = store.status === 'approved';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold text-dark">Welcome, {store.name}</h1>
        <p className="mt-1 text-muted">Manage your store and the products you sell on Khushi Collections.</p>
      </div>

      <StatusBanner store={store} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to={approved ? '/products/new' : '#'}
          aria-disabled={!approved}
          onClick={(e) => {
            if (!approved) e.preventDefault();
          }}
          className={`flex items-center gap-3 rounded-2xl border p-5 ${approved ? 'border-line bg-white hover:border-button' : 'cursor-not-allowed border-line bg-cream/50 opacity-60'}`}
        >
          <PackagePlus aria-hidden className="size-6 text-button" />
          <div>
            <p className="font-semibold">Add a product</p>
            <p className="text-sm text-muted">{approved ? 'List a new item in your store' : 'Available once approved'}</p>
          </div>
        </Link>
        <Link to="/store" className="flex items-center gap-3 rounded-2xl border border-line bg-white p-5 hover:border-button">
          <StoreIcon aria-hidden className="size-6 text-button" />
          <div>
            <p className="font-semibold">Store profile</p>
            <p className="text-sm text-muted">Name, address, logo and banner</p>
          </div>
        </Link>
      </div>

      <div className="rounded-2xl border border-line bg-white p-5">
        <h2 className="font-heading text-lg font-semibold">Your products</h2>
        <p className="mt-1 text-sm text-muted">View, edit and manage everything you have listed.</p>
        <Link to="/products" className={`${buttonClass('secondary')} mt-3`}>
          Go to my products
        </Link>
      </div>
    </div>
  );
}
