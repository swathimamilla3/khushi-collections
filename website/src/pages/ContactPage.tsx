import { errorText } from '@shared/api/client';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button } from '@shared/ui/Button';
import { Input, Textarea } from '@shared/ui/Field';
import { normalizeMobileInput } from '@shared/phone';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { submitSupportTicket } from '../api/content';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { STORE_EMAIL, STORE_PHONES } from '../store-contact';
import { useStoreSettings } from '../store-data';

interface FieldErrors {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

export function ContactPage() {
  usePageTitle('Contact Us');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [ticketResult, setTicketResult] = useState<{ ticketNumber: string; message: string } | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      submitSupportTicket({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        subject: subject.trim(),
        message: message.trim(),
        website,
      }),
    onSuccess: (res) => {
      setTicketResult(res);
      setErrors({});
      setSubmitError('');
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      setWebsite('');
    },
    onError: (err) => setSubmitError(errorText(err)),
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FieldErrors = {};
    if (!name.trim()) nextErrors.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!subject.trim()) nextErrors.subject = 'Enter a subject.';
    if (message.trim().length < 5) nextErrors.message = 'Enter a message of at least 5 characters.';

    const firstBad = (['name', 'email', 'subject', 'message'] as const).find((key) => nextErrors[key]);
    if (firstBad) {
      setErrors(nextErrors);
      setSubmitError('');
      const el = event.currentTarget.elements.namedItem(firstBad);
      if (el instanceof HTMLElement) el.focus();
      return;
    }

    setErrors({});
    setSubmitError('');
    mutation.mutate();
  };

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'Contact Us' }]} />

      <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
        <div className="space-y-6">
          <header>
            <p className="eyebrow text-brown">Support</p>
            <h1 className="mt-1 text-3xl font-semibold text-button">Contact Us</h1>
            <p className="mt-2 text-muted">
              Send us a message and our team will create a support ticket and get back to you.
            </p>
          </header>

          <ContactDetails />
        </div>

        <div className="space-y-6">
          {ticketResult && (
            <div role="status" className="rounded-3xl border border-success bg-white p-6">
              <h2 className="text-lg font-semibold text-success">Request received</h2>
              <p className="mt-2 text-dark">{ticketResult.message}</p>
              <p className="mt-1 text-sm text-muted">Ticket number: {ticketResult.ticketNumber}</p>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit} className="space-y-4 rounded-card border border-line bg-white p-6 md:p-8">
          <div aria-hidden="true" className="sr-only">
            <label htmlFor="contact-website">Leave this field empty</label>
            <input
              id="contact-website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              name="name"
              label="Your name"
              required
              maxLength={80}
              value={name}
              error={errors.name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
            />
            <Input
              name="email"
              label="Email address"
              type="email"
              required
              maxLength={254}
              value={email}
              error={errors.email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              name="phone"
              label="Phone (optional)"
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(normalizeMobileInput(e.target.value))}
            />
            <Input
              name="subject"
              label="Subject"
              required
              maxLength={140}
              value={subject}
              error={errors.subject}
              onChange={(e) => {
                setSubject(e.target.value);
                if (errors.subject) setErrors((prev) => ({ ...prev, subject: undefined }));
              }}
            />
          </div>

          <Textarea
            name="message"
            label="Message"
            required
            rows={5}
            maxLength={2000}
            value={message}
            error={errors.message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (errors.message) setErrors((prev) => ({ ...prev, message: undefined }));
            }}
          />

          {submitError && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {submitError}
            </p>
          )}

          <Button type="submit" loading={mutation.isPending}>
            Send message
          </Button>
        </form>
        </div>
      </div>
    </div>
  );
}

/** Shows store contact details, falling back to default phone/city when omitted. */
function ContactDetails() {
  const contact = useStoreSettings().data?.contact;
  const email = contact?.email || STORE_EMAIL;
  const address = contact?.address || 'Hyderabad, Telangana, India';
  return (
    <dl className="grid gap-4 rounded-card border border-line bg-white p-6 sm:grid-cols-2">
      <div>
        <dt className="text-sm text-muted">Email</dt>
        <dd className="wrap-anywhere">
          <a href={`mailto:${email}`} className="inline-block py-1 font-medium underline">
            {email}
          </a>
        </dd>
      </div>
      <div>
        <dt className="text-sm text-muted">Phone</dt>
        <dd className="flex flex-col wrap-anywhere">
          {contact?.phone ? (
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="inline-block py-1 font-medium underline">
              {contact.phone}
            </a>
          ) : (
            STORE_PHONES.map((p) => (
              <a key={p.tel} href={`tel:${p.tel}`} className="inline-block py-1 font-medium underline">
                {p.display}
              </a>
            ))
          )}
        </dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="text-sm text-muted">Studio &amp; Hours</dt>
        <dd className="whitespace-pre-line wrap-anywhere">{address}</dd>
        <p className="mt-1 text-xs text-muted">Mon – Sat, 10:00 AM – 7:00 PM IST</p>
      </div>
    </dl>
  );
}
