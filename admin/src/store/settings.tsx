import { apiRequest } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Checkbox, Input, Textarea } from '@shared/ui/Field';
import { useQuery } from '@tanstack/react-query';
import { ImageUploadField } from '../components/ImageUploadField';
import { showTime } from '../operations/api';
import { Card, Failed, Heading, Loading, SuperAdminOnly } from '../operations/ui';
import { hundredths, parsePaymentStatus, type Picture, type Settings, typedHundredths } from './api';
import { SettingsPage } from './settings-form';

const lines = (raw: string) => raw.split('\n').map((l) => l.trim()).filter(Boolean);
const none = (problems: object) => Object.values(problems).every((p) => p === undefined);

function Upload({ label, hint, value, change }: { label: string; hint: string; value: Picture | null; change: (value: Picture | null) => void }) {
  return <ImageUploadField label={label} hint={hint} url={value?.url ?? ''} onUploaded={change} onRemove={() => change(null)} />;
}

// --- General ---

const toGeneral = (s: Settings) => ({
  tagline: s.tagline, description: s.description, searchHints: s.searchHints.join('\n'), email: s.contact.email, phone: s.contact.phone,
  address: s.contact.address, instagram: s.social.instagram, youtube: s.social.youtube, whatsapp: s.social.whatsapp,
  logo: s.logo, footerLogo: s.footerLogo, favicon: s.favicon,
});

function generalBody(f: ReturnType<typeof toGeneral>) {
  const url = (value: string) => (/^(https:\/\/[^\s"'<>]+)?$/.test(value.trim()) ? undefined : 'Enter an address that starts with https://');
  const hints = lines(f.searchHints);
  const problems = {
    email: /^([^\s@]+@[^\s@]+\.[^\s@]+)?$/.test(f.email.trim()) ? undefined : 'Enter a valid email address',
    instagram: url(f.instagram),
    youtube: url(f.youtube),
    whatsapp: url(f.whatsapp),
    searchHints: hints.length > 10 || hints.some((h) => h.length > 40) ? 'Enter at most 10 lines of 40 characters' : undefined,
  };
  if (!none(problems)) return { problems };
  const { tagline, description, logo, footerLogo, favicon } = f;
  return {
    body: {
      tagline, description, searchHints: hints, logo, footerLogo, favicon,
      contact: { email: f.email.trim(), phone: f.phone, address: f.address },
      social: { instagram: f.instagram.trim(), youtube: f.youtube.trim(), whatsapp: f.whatsapp.trim() },
    },
  };
}

const symbol = (currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;

const H2 = ({ children }: { children: string }) => <h2 className="border-t border-admin-line pt-5 text-lg font-semibold">{children}</h2>;

export function GeneralSettingsPage() {
  return (
    <SettingsPage title="General Settings" part="general" toForm={toGeneral} toBody={generalBody}>
      {({ form, set, problems, settings }) => (
        <>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Store name</dt>
              <dd className="font-semibold wrap-anywhere">{settings.store.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Currency</dt>
              <dd className="font-semibold">{`${symbol(settings.store.currency)} (${settings.store.currency})`}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted">The name and the currency are set on the server (STORE_NAME and STORE_CURRENCY).</p>
          <Input label="Tagline" maxLength={120} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} />
          <Textarea label="Description" hint="Shown in the footer" rows={3} maxLength={600} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          <Textarea
            label="Search suggestions"
            hint="One in each line"
            rows={4}
            maxLength={500}
            value={form.searchHints}
            error={problems.searchHints}
            onChange={(e) => set({ searchHints: e.target.value })}
          />
          <H2>Contact</H2>
          <p className="text-sm text-muted">Shown on the contact page. What is empty is not shown.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Email" type="email" maxLength={254} value={form.email} error={problems.email} onChange={(e) => set({ email: e.target.value })} />
            <Input label="Phone" type="tel" maxLength={30} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </div>
          <Textarea label="Address" rows={3} maxLength={300} value={form.address} onChange={(e) => set({ address: e.target.value })} />
          <H2>Social links</H2>
          <Input label="Instagram" type="url" maxLength={300} value={form.instagram} error={problems.instagram} onChange={(e) => set({ instagram: e.target.value })} />
          <Input label="YouTube" type="url" maxLength={300} value={form.youtube} error={problems.youtube} onChange={(e) => set({ youtube: e.target.value })} />
          <Input label="WhatsApp" type="url" maxLength={300} value={form.whatsapp} error={problems.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} />
          <H2>Logos</H2>
          <Upload label="Logo" hint="Square. Without one the store shows its own picture." value={form.logo} change={(logo) => set({ logo })} />
          <Upload label="Footer logo" hint="On the dark footer. Without one the logo is used." value={form.footerLogo} change={(footerLogo) => set({ footerLogo })} />
          <Upload label="Favicon" hint="The small square picture in the browser tab." value={form.favicon} change={(favicon) => set({ favicon })} />
        </>
      )}
    </SettingsPage>
  );
}

// --- Add-on fees ---

const typedFee = (fee: number | null) => (fee === null ? '' : typedHundredths(fee));
const toFees = (s: Settings) => ({ fallPico: typedFee(s.addOnFees.fallPico), underskirt: typedFee(s.addOnFees.underskirt) });

function feesBody(f: ReturnType<typeof toFees>) {
  const read = (raw: string) => (raw.trim() === '' ? null : hundredths(raw, 100_000_000));
  const wrong = (raw: string) => (raw.trim() !== '' && read(raw) === null ? 'Enter an amount such as 99 or 99.50' : undefined);
  const problems = { fallPico: wrong(f.fallPico), underskirt: wrong(f.underskirt) };
  return none(problems) ? { body: { addOnFees: { fallPico: read(f.fallPico), underskirt: read(f.underskirt) } } } : { problems };
}

export function AddOnFeesPage() {
  return (
    <SettingsPage
      title="Add-on Fees"
      part="fees"
      intro="For each piece, in rupees. An add-on without a fee is not offered; 0 offers it free."
      toForm={toFees}
      toBody={feesBody}
    >
      {({ form, set, problems }) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Fall & Pico" inputMode="decimal" maxLength={12} value={form.fallPico} error={problems.fallPico} onChange={(e) => set({ fallPico: e.target.value })} />
          <Input label="Underskirt" inputMode="decimal" maxLength={12} value={form.underskirt} error={problems.underskirt} onChange={(e) => set({ underskirt: e.target.value })} />
        </div>
      )}
    </SettingsPage>
  );
}

// --- Tax ---

const toTax = (s: Settings) => ({ enabled: s.tax.enabled, label: s.tax.label, rate: typedHundredths(s.tax.rate) });

function taxBody(f: ReturnType<typeof toTax>) {
  const rate = hundredths(f.rate, 10_000);
  const problems = {
    label: f.label.trim() ? undefined : 'Enter a label',
    rate: rate === null ? 'Enter a percentage from 0 to 100, such as 5 or 12.5' : undefined,
  };
  return none(problems) ? { body: { tax: { enabled: f.enabled, label: f.label, rate } } } : { problems };
}

export function TaxPage() {
  return (
    <SettingsPage title="Tax" part="tax" intro="Added to new orders. Orders that exist keep their tax." toForm={toTax} toBody={taxBody}>
      {({ form, set, problems }) => (
        <>
          <Checkbox label="Charge tax" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Label" hint="Customers see it, such as GST" maxLength={30} value={form.label} error={problems.label} onChange={(e) => set({ label: e.target.value })} />
            <Input label="Rate in percent" inputMode="decimal" maxLength={6} value={form.rate} error={problems.rate} onChange={(e) => set({ rate: e.target.value })} />
          </div>
        </>
      )}
    </SettingsPage>
  );
}

// --- Cities ---

const toCities = (s: Settings) => ({ cities: s.serviceCities.join('\n') });

function citiesBody(f: ReturnType<typeof toCities>) {
  const cities = lines(f.cities);
  if (cities.length > 100 || cities.some((c) => c.length > 80)) return { problems: { cities: 'Enter at most 100 cities of 80 characters' } };
  return { body: { serviceCities: cities } };
}

export function ServiceCitiesPage() {
  return (
    <SettingsPage
      title="Service Cities"
      part="cities"
      intro="Delivery By Rapido is offered to addresses in these cities. Without any it is not offered."
      toForm={toCities}
      toBody={citiesBody}
    >
      {({ form, set, problems }) => (
        <Textarea label="Cities" hint="One in each line" rows={8} value={form.cities} error={problems.cities} onChange={(e) => set({ cities: e.target.value })} />
      )}
    </SettingsPage>
  );
}

// --- Payments ---

const ENVIRONMENTS: Record<string, [string, string]> = {
  live: ['Live', 'Customers pay with real money.'],
  test: ['Test', "No real money moves. Use the provider's test cards."],
  mock: ['Practice', 'A built-in practice provider for development. No real money moves.'],
  none: ['Off', 'No payment provider is set up, so nobody can order.'],
};
const PROVIDERS: Record<string, string> = { razorpay: 'Razorpay', mock: 'Practice provider', none: 'None' };

export function PaymentsPage() {
  return (
    <SuperAdminOnly title="Payments">
      <Heading>Payments</Heading>
      <PaymentStatusCard />
    </SuperAdminOnly>
  );
}

function PaymentStatusCard() {
  const status = useQuery({
    queryKey: ['admin', 'payment-status'],
    queryFn: ({ signal }) => apiRequest('/admin/payment-status', parsePaymentStatus, { signal }),
  });
  if (status.isPending) return <Loading what="payment status" />;
  if (status.isError) return <Failed error={status.error} retry={() => void status.refetch()} />;
  const { provider, environment, currency, lastNotice } = status.data;
  const [name, about] = ENVIRONMENTS[environment] ?? [environment, ''];
  const on = provider !== 'none';
  return (
    <Card className="mt-5 max-w-3xl">
      <dl className="grid gap-5 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted">Status</dt>
          <dd className="mt-1">
            <Badge tone={on ? 'gold' : 'dark'}>{on ? 'Set up' : 'Not set up'}</Badge>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Provider</dt>
          <dd className="font-semibold">{PROVIDERS[provider] ?? provider}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Environment</dt>
          <dd className="font-semibold">{name}</dd>
          <dd className="text-sm text-muted">{about}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Currency</dt>
          <dd className="font-semibold">{currency}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Last notice from the provider</dt>
          <dd className="font-semibold">{lastNotice ? showTime(lastNotice) : 'None in the last 30 days'}</dd>
        </div>
      </dl>
      <p className="mt-5 text-sm text-muted">Keys are kept on the server. They cannot be seen or changed here.</p>
    </Card>
  );
}
