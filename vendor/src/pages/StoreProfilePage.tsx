import { ApiError, errorText } from '@shared/api/client';
import { SESSION_KEY } from '@shared/api/query-client';
import { Button } from '@shared/ui/Button';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Textarea } from '@shared/ui/Field';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { fetchStoreProfile, type Store, updateStoreProfile } from '../api/store';
import { uploadVendorMedia } from '../api/catalogue';

interface ProfileFormState {
  name: string;
  company: string;
  phone: string;
  line: string;
  city: string;
  state: string;
  pin: string;
  description: string;
  logoUrl: string;
  logoPublicId: string;
  bannerUrl: string;
  bannerPublicId: string;
}

function formFromStore(s: Store): ProfileFormState {
  return {
    name: s.name,
    company: s.company,
    phone: s.phone,
    line: s.address.line,
    city: s.address.city,
    state: s.address.state,
    pin: s.address.pin,
    description: s.description,
    logoUrl: s.logoUrl,
    logoPublicId: s.logoPublicId ?? '',
    bannerUrl: s.bannerUrl,
    bannerPublicId: s.bannerPublicId ?? '',
  };
}

export function StoreProfilePage() {
  const storeQuery = useQuery({ queryKey: ['vendor-store'], queryFn: ({ signal }) => fetchStoreProfile(signal) });

  if (storeQuery.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading store" className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (storeQuery.isError) {
    return (
      <ErrorState
        title="Could not load your store"
        message={errorText(storeQuery.error)}
        actionLabel="Try again"
        onAction={() => void storeQuery.refetch()}
      />
    );
  }
  return <StoreProfileForm key={storeQuery.data.revision} store={storeQuery.data} />;
}

function StoreProfileForm({ store }: { store: Store }) {
  const toast = useToast();
  const client = useQueryClient();
  const logoInputId = useId();
  const bannerInputId = useId();

  const [form, setForm] = useState<ProfileFormState>(() => formFromStore(store));
  const [revision] = useState(store.revision);
  const [saveError, setSaveError] = useState('');
  const [uploading, setUploading] = useState<'logo' | 'banner' | null>(null);
  const baseline = useMemo(() => JSON.stringify(formFromStore(store)), [store]);
  const dirty = JSON.stringify(form) !== baseline;

  const set = (key: keyof ProfileFormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const uploadImage = async (which: 'logo' | 'banner', files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file) return;
    setUploading(which);
    setSaveError('');
    try {
      const res = await uploadVendorMedia(file);
      setForm((f) =>
        which === 'logo'
          ? { ...f, logoUrl: res.url, logoPublicId: res.publicId }
          : { ...f, bannerUrl: res.url, bannerPublicId: res.publicId },
      );
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setUploading(null);
    }
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      updateStoreProfile({
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        address: { line: form.line.trim(), city: form.city.trim(), state: form.state.trim(), pin: form.pin.trim() },
        description: form.description.trim(),
        logoUrl: form.logoUrl,
        ...(form.logoPublicId ? { logoPublicId: form.logoPublicId } : {}),
        bannerUrl: form.bannerUrl,
        ...(form.bannerPublicId ? { bannerPublicId: form.bannerPublicId } : {}),
        revision,
      }),
    onSuccess: (saved) => {
      setSaveError('');
      void client.setQueryData(['vendor-store'], saved);
      void client.invalidateQueries({ queryKey: SESSION_KEY });
      toast('Store profile saved.', 'success');
    },
    onError: (err) => setSaveError(err instanceof ApiError ? err.message : errorText(err)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="font-heading text-2xl font-semibold">Store profile</h1>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Store details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Store name" maxLength={120} value={form.name} onChange={set('name')} />
            <Input label="Company / legal name" maxLength={160} value={form.company} onChange={set('company')} />
            <Input label="Phone" type="tel" maxLength={20} value={form.phone} onChange={set('phone')} />
            <Input label="Email" value={store.email} readOnly hint="Contact an admin to change your email." />
          </div>
          <Textarea label="About your store" rows={3} maxLength={500} value={form.description} onChange={set('description')} />
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Address</h2>
          <Input label="Address line" maxLength={200} value={form.line} onChange={set('line')} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="City" maxLength={80} value={form.city} onChange={set('city')} />
            <Input label="State" maxLength={80} value={form.state} onChange={set('state')} />
            <Input label="PIN" maxLength={10} value={form.pin} onChange={set('pin')} />
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Logo & banner</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-semibold">Logo</p>
              {form.logoUrl && <SafeImage src={form.logoUrl} alt="Store logo" className="size-24 rounded-xl border border-admin-line object-cover" />}
              <label htmlFor={logoInputId} className="sr-only">
                Upload logo
              </label>
              <input
                id={logoInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploading !== null}
                onChange={(e) => {
                  const files = e.target.files;
                  void uploadImage('logo', files).finally(() => {
                    e.target.value = '';
                  });
                }}
                className="block max-w-full text-sm file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-full file:border file:border-brown file:bg-white file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-button hover:file:bg-cream"
              />
              {uploading === 'logo' && <p className="text-sm text-muted">Uploading…</p>}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Banner</p>
              {form.bannerUrl && <SafeImage src={form.bannerUrl} alt="Store banner" className="h-24 w-full rounded-xl border border-admin-line object-cover" />}
              <label htmlFor={bannerInputId} className="sr-only">
                Upload banner
              </label>
              <input
                id={bannerInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploading !== null}
                onChange={(e) => {
                  const files = e.target.files;
                  void uploadImage('banner', files).finally(() => {
                    e.target.value = '';
                  });
                }}
                className="block max-w-full text-sm file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-full file:border file:border-brown file:bg-white file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-button hover:file:bg-cream"
              />
              {uploading === 'banner' && <p className="text-sm text-muted">Uploading…</p>}
            </div>
          </div>
          {store.status !== 'approved' && (
            <p className="text-sm text-muted">Photo uploads unlock once an admin approves your store.</p>
          )}
        </section>

        {saveError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {saveError}
          </p>
        )}

        <div className="flex items-center justify-end gap-3">
          <Button type="submit" loading={saveMutation.isPending} disabled={!dirty}>
            Save profile
          </Button>
        </div>
      </form>
    </div>
  );
}
