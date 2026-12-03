import { Button } from '@shared/ui/Button';
import { Checkbox, Input, Textarea } from '@shared/ui/Field';
import type { ReactNode } from 'react';
import type { HomeImage, HomeSections, HomeSlide } from '../api/cms';
import { ImageUploadField } from './ImageUploadField';

interface Props {
  sections: HomeSections;
  change: (patch: Partial<HomeSections>) => void;
}

const replace = <T,>(list: readonly T[], index: number, patch: Partial<T>) => list.map((item, i) => (i === index ? { ...item, ...patch } : item));
const without = <T,>(list: readonly T[], index: number) => list.filter((_, i) => i !== index);
function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list];
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
      <h2 className="text-lg font-semibold text-dark">{title}</h2>
      {children}
    </section>
  );
}

const Item = ({ children }: { children: ReactNode }) => <div className="space-y-3 rounded-lg border border-admin-line p-4">{children}</div>;

function Places({ what, index, length, move, remove }: { what: string; index: number; length: number; move: (to: number) => void; remove: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" aria-label={`Move ${what} up`} disabled={index === 0} onClick={() => move(index - 1)}>
        Move Up
      </Button>
      <Button variant="secondary" aria-label={`Move ${what} down`} disabled={index === length - 1} onClick={() => move(index + 1)}>
        Move Down
      </Button>
      <Button variant="secondary" aria-label={`Remove ${what}`} onClick={remove}>
        Remove
      </Button>
    </div>
  );
}

/** Pictures over the banner, what they and the background show, and the second button. */
export function SlideExtras({ slide, change }: { slide: HomeSlide; change: (patch: Partial<HomeSlide>) => void }) {
  const background = slide.background;
  const floating = (list: HomeImage[]) => change({ floating: list });
  const [first, second] = slide.buttons;
  return (
    <>
      {background && (
        <Input
          label="What the background shows"
          hint="For people who cannot see it"
          maxLength={200}
          value={background.alt}
          onChange={(e) => change({ background: { ...background, alt: e.target.value } })}
        />
      )}
      {slide.floating.map((image, i) => (
        <Item key={`${image.url}${i}`}>
          <ImageUploadField
            label={`Floating image ${i + 1}`}
            url={image.url}
            alt={image.alt}
            onUploaded={({ url, publicId }) => floating(replace(slide.floating, i, { url, publicId }))}
            onRemove={() => floating(without(slide.floating, i))}
          />
          <Input label={`What floating image ${i + 1} shows`} maxLength={200} value={image.alt} onChange={(e) => floating(replace(slide.floating, i, { alt: e.target.value }))} />
        </Item>
      ))}
      {slide.floating.length < 3 && (
        <ImageUploadField
          label="Add a floating image"
          hint="Up to 3, over the banner"
          url=""
          onUploaded={({ url, publicId }) => floating([...slide.floating, { url, alt: '', publicId }])}
          onRemove={() => undefined}
        />
      )}
      {first &&
        (second ? (
          <Item>
            <div className="grid gap-3 md:grid-cols-2">
              <Input label="Second Button Label" required maxLength={40} value={second.label} onChange={(e) => change({ buttons: [first, { ...second, label: e.target.value }] })} />
              <Input label="Second Button Link" required maxLength={240} value={second.href} onChange={(e) => change({ buttons: [first, { ...second, href: e.target.value }] })} />
            </div>
            <Button variant="secondary" onClick={() => change({ buttons: [first] })}>
              Remove second button
            </Button>
          </Item>
        ) : (
          <Button variant="secondary" onClick={() => change({ buttons: [first, { label: 'Learn More', href: '/about' }] })}>
            Add second button
          </Button>
        ))}
    </>
  );
}

export function StorySteps({ sections, change }: Props) {
  const { story } = sections;
  const steps = (list: HomeSections['story']['steps']) => change({ story: { ...story, steps: list } });
  return (
    <>
      {story.steps.map((step, i) => (
        <Item key={i}>
          <Input label={`Step ${i + 1} title`} required maxLength={80} value={step.title} onChange={(e) => steps(replace(story.steps, i, { title: e.target.value }))} />
          <Textarea label={`Step ${i + 1} text`} rows={2} maxLength={300} value={step.text} onChange={(e) => steps(replace(story.steps, i, { text: e.target.value }))} />
          <Places what={`step ${i + 1}`} index={i} length={story.steps.length} move={(to) => steps(moved(story.steps, i, to))} remove={() => steps(without(story.steps, i))} />
        </Item>
      ))}
      {story.steps.length < 6 && (
        <Button variant="secondary" onClick={() => steps([...story.steps, { title: '', text: '' }])}>
          Add Step
        </Button>
      )}
    </>
  );
}

export function SocialEditor({ sections, change }: Props) {
  const { social } = sections;
  const entries = (list: HomeSections['social']['entries']) => change({ social: { ...social, entries: list } });
  return (
    <Section title="Social Feed">
      <Checkbox label="Show on storefront" checked={social.enabled} onChange={(e) => change({ social: { ...social, enabled: e.target.checked } })} />
      <Input label="Social Section Title" required maxLength={80} value={social.title} onChange={(e) => change({ social: { ...social, title: e.target.value } })} />
      {social.entries.length === 0 && <p className="text-sm text-muted">No pictures yet. The section is shown when there is one.</p>}
      {social.entries.map((entry, i) => (
        <Item key={`${entry.image.url}${i}`}>
          <ImageUploadField
            label={`Picture ${i + 1}`}
            url={entry.image.url}
            alt={entry.image.alt}
            onUploaded={({ url, publicId }) => entries(replace(social.entries, i, { image: { ...entry.image, url, publicId } }))}
            onRemove={() => entries(without(social.entries, i))}
          />
          <Input
            label={`What picture ${i + 1} shows`}
            required
            maxLength={200}
            value={entry.image.alt}
            onChange={(e) => entries(replace(social.entries, i, { image: { ...entry.image, alt: e.target.value } }))}
          />
          <Input
            label={`Link of picture ${i + 1}`}
            hint="An https address or a page of this store, such as /products"
            required
            maxLength={500}
            value={entry.href}
            onChange={(e) => entries(replace(social.entries, i, { href: e.target.value }))}
          />
          <Places
            what={`picture ${i + 1}`}
            index={i}
            length={social.entries.length}
            move={(to) => entries(moved(social.entries, i, to))}
            remove={() => entries(without(social.entries, i))}
          />
        </Item>
      ))}
      {social.entries.length < 12 && (
        <ImageUploadField
          label="Add a picture"
          url=""
          onUploaded={({ url, publicId }) => entries([...social.entries, { image: { url, alt: '', publicId }, href: '' }])}
          onRemove={() => undefined}
        />
      )}
    </Section>
  );
}

const ROWS = [
  ['new-arrival', 'New arrivals'], ['weekend-sale', 'Weekend sale'], ['regular', 'Regular'], ['trending', 'Trending'], ['bestseller', 'Bestsellers'],
  ['festive', 'Festive'],
] as const;

export function RowsEditor({ sections, change }: Props) {
  return (
    <Section title="Product Rows">
      <p className="text-sm text-muted">Each row shows the products with that flag. Empty rows are not shown.</p>
      {ROWS.map(([key, name]) => (
        <div key={key} className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1 basis-56">
            <Input label={`${name}: title`} required maxLength={80} value={sections[key].title} onChange={(e) => change({ [key]: { ...sections[key], title: e.target.value } })} />
          </div>
          <Checkbox
            label={`Show ${name.toLowerCase()}`}
            className="min-h-11"
            checked={sections[key].enabled}
            onChange={(e) => change({ [key]: { ...sections[key], enabled: e.target.checked } })}
          />
        </div>
      ))}
    </Section>
  );
}

export function PricesEditor({ sections, change }: Props) {
  const { prices } = sections;
  const limits = (list: number[]) => change({ prices: { ...prices, limits: list } });
  return (
    <Section title="Shop by Price">
      <Checkbox label="Show shop by price" checked={prices.enabled} onChange={(e) => change({ prices: { ...prices, enabled: e.target.checked } })} />
      <Input label="Price Section Title" required maxLength={80} value={prices.title} onChange={(e) => change({ prices: { ...prices, title: e.target.value } })} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {prices.limits.map((limit, i) => (
          <Item key={i}>
            <Input
              label={`Up to, in rupees (${i + 1})`}
              type="number"
              min={1}
              max={10_000_000}
              step={1}
              required
              value={limit === 0 ? '' : limit / 100}
              onChange={(e) => limits(prices.limits.map((l, n) => (n === i ? Math.round(Number(e.target.value)) * 100 : l)))}
            />
            <Button variant="secondary" aria-label={`Remove price ${i + 1}`} onClick={() => limits(without(prices.limits, i))}>
              Remove
            </Button>
          </Item>
        ))}
      </div>
      {prices.limits.length < 12 && (
        <Button variant="secondary" onClick={() => limits([...prices.limits, 0])}>
          Add Price
        </Button>
      )}
    </Section>
  );
}
