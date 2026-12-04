import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Checkbox, Input, Textarea } from '@shared/ui/Field';
import {
  getAdminHome,
  saveAdminHome,
  type HomeSections,
  type HomeSlide,
} from '../api/cms';
import { PricesEditor, RowsEditor, SlideExtras, SocialEditor, StorySteps } from '../components/HomeSectionEditors';
import { ImageUploadField } from '../components/ImageUploadField';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

function swap<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  if (item !== undefined) copy.splice(to, 0, item);
  return copy;
}

export function HomeContentPage() {
  const [sections, setSections] = useState<HomeSections | null>(null);
  const [revision, setRevision] = useState(0);
  const [initialSnapshot, setInitialSnapshot] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setConflict(null);
    try {
      const res = await getAdminHome();
      setSections(res.sections);
      setRevision(res.revision);
      setInitialSnapshot(JSON.stringify(res.sections));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Home page content');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  const dirty = useMemo(() => {
    if (!sections) return false;
    return JSON.stringify(sections) !== initialSnapshot;
  }, [sections, initialSnapshot]);

  const { blocker, markClean } = useUnsavedGuard(dirty);

  function change(patch: Partial<HomeSections>) {
    setSections((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function updateSlide(index: number, patch: Partial<HomeSlide>) {
    setSections((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        hero: {
          ...prev.hero,
          slides: prev.hero.slides.map((s, i) => (i === index ? { ...s, ...patch } : s)),
        },
      };
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sections) return;
    setSaving(true);
    setError(null);
    setConflict(null);
    setNotice(null);
    try {
      const saved = await saveAdminHome(sections, revision);
      setSections(saved.sections);
      setRevision(saved.revision);
      setInitialSnapshot(JSON.stringify(saved.sections));
      markClean();
      setNotice('Home page saved and published to the storefront.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save Home page content');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">Home Page</h1>
          <p className="text-sm text-muted">
            Manage hero banners, brand story, values, social gallery, and section titles.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void load()}
          disabled={loading || saving}
        >
          Reload
        </Button>
      </div>

      {loading && <p className="rounded-lg border border-admin-line bg-white p-6 text-sm text-muted">Loading Home page content…</p>}
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{conflict}</span>
          <Button onClick={() => void load()}
          >
            Reload latest
          </Button>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {sections && !loading && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-8">
          {/* Hero Slides */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-dark">Hero Banners</h2>
              <Checkbox label="Show banners" checked={sections.hero.enabled} onChange={(e) => change({ hero: { ...sections.hero, enabled: e.target.checked } })} />
              <Button variant="secondary" disabled={sections.hero.slides.length >= 8}
                onClick={() =>
                  setSections({
                    ...sections,
                    hero: {
                      ...sections.hero,
                      slides: [
                        ...sections.hero.slides,
                        {
                          enabled: true,
                          tagline: '',
                          headline: 'New Collection',
                          text: '',
                          background: null,
                          floating: [],
                          buttons: [{ label: 'Shop Now', href: '/products' }],
                        },
                      ],
                    },
                  })
                }
              >
                Add Slide
              </Button>
            </div>

            {sections.hero.slides.length === 0 ? (
              <p className="text-sm text-muted">No hero slides yet. Add a slide to display a banner.</p>
            ) : (
              <div className="space-y-4">
                {sections.hero.slides.map((slide, idx) => (
                  <div key={idx} className="space-y-3 rounded-lg border border-admin-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-dark">Slide {idx + 1}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Checkbox label="Active" checked={slide.enabled}
                            onChange={(e) => updateSlide(idx, { enabled: e.target.checked })} />
                        <Button variant="secondary" disabled={idx === 0}
                          onClick={() =>
                            setSections({
                              ...sections,
                              hero: { ...sections.hero, slides: swap(sections.hero.slides, idx, idx - 1) },
                            })
                          }
                        >
                          Move Up
                        </Button>
                        <Button variant="secondary" disabled={idx === sections.hero.slides.length - 1}
                          onClick={() =>
                            setSections({
                              ...sections,
                              hero: { ...sections.hero, slides: swap(sections.hero.slides, idx, idx + 1) },
                            })
                          }
                        >
                          Move Down
                        </Button>
                        <Button variant="secondary" onClick={() =>
                            setSections({
                              ...sections,
                              hero: {
                                ...sections.hero,
                                slides: sections.hero.slides.filter((_, i) => i !== idx),
                              },
                            })
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <Input label="Tagline" maxLength={60}
                          value={slide.tagline}
                          onChange={(e) => updateSlide(idx, { tagline: e.target.value })} />
                      <Input label="Headline" required
                          maxLength={120}
                          value={slide.headline}
                          onChange={(e) => updateSlide(idx, { headline: e.target.value })} />
                    </div>

                    <Textarea label="Description" rows={2}
                        maxLength={280}
                        value={slide.text}
                        onChange={(e) => updateSlide(idx, { text: e.target.value })} />

                    <ImageUploadField
                      label="Background Banner Image"
                      url={slide.background?.url ?? ''}
                      onUploaded={({ url, publicId }) =>
                        updateSlide(idx, {
                          background: { url, alt: slide.headline, publicId },
                        })
                      }
                      onRemove={() => updateSlide(idx, { background: null })}
                    />

                    <div className="grid gap-3 md:grid-cols-2">
                      <Input label="Primary Button Label" maxLength={40}
                          value={slide.buttons[0]?.label ?? ''}
                          onChange={(e) => {
                            const label = e.target.value;
                            const href = slide.buttons[0]?.href ?? '/products';
                            updateSlide(idx, {
                              buttons: label ? [{ label, href }, ...slide.buttons.slice(1)] : slide.buttons.slice(1),
                            });
                          }} />
                      <Input label="Primary Button Link" maxLength={240}
                          value={slide.buttons[0]?.href ?? ''}
                          onChange={(e) => {
                            const href = e.target.value;
                            const label = slide.buttons[0]?.label ?? 'Shop Now';
                            updateSlide(idx, {
                              buttons: [{ label, href }, ...slide.buttons.slice(1)],
                            });
                          }} />
                    </div>
                    <SlideExtras slide={slide} change={(patch) => updateSlide(idx, patch)} />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Brand Story */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-dark">Brand Story</h2>
              <Checkbox label="Show on storefront" checked={sections.story.enabled}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      story: { ...sections.story, enabled: e.target.checked },
                    })
                  } />
            </div>
            <Input label="Section Title" maxLength={120}
                value={sections.story.title}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    story: { ...sections.story, title: e.target.value },
                  })
                } />
            <Textarea label="Story Narrative" rows={4}
                maxLength={1500}
                value={sections.story.text}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    story: { ...sections.story, text: e.target.value },
                  })
                } />
            <ImageUploadField
              label="Story Feature Image"
              url={sections.story.image?.url ?? ''}
              onUploaded={({ url, publicId }) =>
                setSections((prev) =>
                  prev
                    ? {
                      ...prev,
                      story: {
                        ...prev.story,
                        image: { url, alt: prev.story.title || 'Brand story', publicId },
                      },
                    }
                    : prev,
                )
              }
              onRemove={() =>
                setSections((prev) =>
                  prev ? { ...prev, story: { ...prev.story, image: null } } : prev,
                )
              }
            />
            <StorySteps sections={sections} change={change} />
          </section>

          {/* Brand Values */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-dark">Brand Values</h2>
              <div className="flex items-center gap-3">
                <Checkbox label="Show on storefront" checked={sections.values.enabled}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        values: { ...sections.values, enabled: e.target.checked },
                      })
                    } />
                <Button variant="secondary" disabled={sections.values.items.length >= 6}
                  onClick={() =>
                    setSections({
                      ...sections,
                      values: {
                        ...sections.values,
                        items: [...sections.values.items, { title: 'Craftsmanship', text: '' }],
                      },
                    })
                  }
                >
                  Add Value
                </Button>
              </div>
            </div>
            <Input label="Values Section Title" maxLength={80}
                value={sections.values.title}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    values: { ...sections.values, title: e.target.value },
                  })
                } />
            <div className="grid gap-3 md:grid-cols-2">
              {sections.values.items.map((item, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-admin-line p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted">Value {idx + 1}</span>
                    <Button variant="secondary" onClick={() =>
                        setSections({
                          ...sections,
                          values: {
                            ...sections.values,
                            items: sections.values.items.filter((_, i) => i !== idx),
                          },
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  <Input
                    label="Title"
                    required
                    maxLength={80}
                    value={item.title}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        values: {
                          ...sections.values,
                          items: sections.values.items.map((v, i) =>
                            i === idx ? { ...v, title: e.target.value } : v,
                          ),
                        },
                      })
                    }
                  />
                  <Textarea
                    label="Text"
                    rows={2}
                    maxLength={300}
                    value={item.text}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        values: {
                          ...sections.values,
                          items: sections.values.items.map((v, i) =>
                            i === idx ? { ...v, text: e.target.value } : v,
                          ),
                        },
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </section>

          <SocialEditor sections={sections} change={change} />
          <RowsEditor sections={sections} change={change} />
          <PricesEditor sections={sections} change={change} />

          {/* Storefront Sections & Newsletter */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <h2 className="text-lg font-semibold text-dark">Storefront Sections &amp; Newsletter</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Categories Section Title" maxLength={80}
                  value={sections.categories.title}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      categories: { ...sections.categories, title: e.target.value },
                    })
                  } />
              <Checkbox label="Show Categories Grid" checked={sections.categories.enabled}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      categories: { ...sections.categories, enabled: e.target.checked },
                    })
                  }
                />
                Show Categories Grid
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Categories Promo Pill</span>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="FESTIVE SALE: EXTRA 15% OFF | CODE: FESTIVE15"
                  value={sections.categories.promoText}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      categories: { ...sections.categories, promoText: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted">Offer Link Label</span>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="Explore All Offers"
                    value={sections.categories.offerLabel}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        categories: { ...sections.categories, offerLabel: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted">Offer Link URL</span>
                  <input
                    type="text"
                    maxLength={240}
                    placeholder="/products?flag=festive"
                    value={sections.categories.offerHref ?? ''}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        categories: {
                          ...sections.categories,
                          offerHref: e.target.value.trim() || undefined,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-sm"
                  />
                </label>
              </div>
              <Checkbox
                label="Show Newsletter"
                className="md:col-span-2"
                checked={sections.newsletter.enabled}
                onChange={(e) => change({ newsletter: { ...sections.newsletter, enabled: e.target.checked } })}
              />
              <Input
                label="Newsletter Heading"
                maxLength={80}
                  value={sections.newsletter.title}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      newsletter: { ...sections.newsletter, title: e.target.value },
                    })
                  } />
              <Input label="Newsletter Subtitle" maxLength={240}
                  value={sections.newsletter.text}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      newsletter: { ...sections.newsletter, text: e.target.value },
                    })
                  } />
            </div>
          </section>

          <div className="flex items-center justify-between rounded-xl border border-admin-line bg-white p-4">
            <span className="text-xs text-muted">Revision {revision}</span>
            <Button type="submit"
              disabled={saving || !dirty}
            >
              {saving ? 'Saving…' : 'Save Home Page'}
            </Button>
          </div>
        </form>
      )}

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
