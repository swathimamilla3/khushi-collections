import { apiRequest, ApiError, errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { useState } from 'react';
import { parsePlace, type Place } from '../api/orders';

const position = () =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    if (!('geolocation' in navigator)) reject(new Error('unsupported'));
    else navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('refused')), { timeout: 10_000 });
  });

/** The browser asks for permission; the position goes to the server only for this lookup. */
export function LocateButton({ onFound }: { onFound: (place: Place) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locate = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { coords } = await position();
      const body = { latitude: coords.latitude, longitude: coords.longitude };
      onFound(await apiRequest('/checkout/locate', parsePlace, { method: 'POST', body }));
      setMessage('Please check what was filled in.');
    } catch (error) {
      setMessage(error instanceof ApiError ? errorText(error) : 'Your location is not available. Please type the address.');
    }
    setBusy(false);
  };
  return (
    <div>
      <Button variant="secondary" loading={busy} onClick={() => void locate()}>
        Use my location
      </Button>
      <p role="status" className="mt-1 text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
