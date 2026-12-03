import { errorText } from '@shared/api/client';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button } from '@shared/ui/Button';
import { Input, Textarea } from '@shared/ui/Field';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { submitSupportTicket } from '../api/content';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';

export function ContactPage() {
  usePageTitle('Contact Us');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [formError, setFormError] = useState('');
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
      setFormError('');
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      setWebsite('');
    },
    onError: (err) => setFormError(errorText(err)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setFormError('Enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!subject.trim()) {
      setFormError('Enter a subject.');
      return;
    }
    if (message.trim().length < 5) {
      setFormError('Enter a message of at least 5 characters.');
      return;
    }
    setFormError('');
    mutation.mutate();
  };

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'Contact Us' }]} />

      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <p className="eyebrow text-brown">Support</p>
          <h1 className="mt-1 text-3xl font-semibold text-button">Contact Us</h1>
          <p className="mt-2 text-muted">
            Send us a message and our team will create a support ticket and get back to you.
          </p>
        </header>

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
              label="Your name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Email address"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Phone (optional)"
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Input
              label="Subject"
              required
              maxLength={140}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <Textarea
            label="Message"
            required
            rows={5}
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />

          {formError && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {formError}
            </p>
          )}

          <Button type="submit" loading={mutation.isPending}>
            Send message
          </Button>
        </form>
      </div>
    </div>
  );
}
