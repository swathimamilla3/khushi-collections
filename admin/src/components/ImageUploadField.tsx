import { errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { SafeImage } from '@shared/ui/SafeImage';
import { useId, useState } from 'react';
import { uploadAdminMedia } from '../api/catalogue';

interface Props {
  label: string;
  url: string;
  alt?: string;
  hint?: string;
  onUploaded: (media: { url: string; publicId: string }) => void;
  onRemove: () => void;
}

export function ImageUploadField({ label, url, alt = '', hint, onUploaded, onRemove }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const uploaded = await uploadAdminMedia(file);
      onUploaded({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-4">
        {url && (
          <SafeImage
            src={url}
            alt={alt || label}
            className="size-20 shrink-0 rounded-xl border border-admin-line object-cover"
          />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void handleFile(file);
            }}
            className="block w-full text-sm text-dark file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-brown file:bg-white file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-button hover:file:bg-cream"
          />
          {hint && <p className="text-xs text-muted">{hint}</p>}
          {busy && <p className="text-xs text-muted">Uploading image…</p>}
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
        </div>
        {url && (
          <Button variant="secondary" onClick={onRemove} disabled={busy}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}
