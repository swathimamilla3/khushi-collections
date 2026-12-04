import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import {
  getAdminHome,
  saveAdminHome,
  type HomeSections,
  type HomeSlide,
} from '../api/cms';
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
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || saving}
          className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm font-medium text-dark hover:bg-admin-page disabled:opacity-50"
        >
          Reload
        </button>
      </div>

      {loading && <p className="rounded-lg border border-admin-line bg-white p-6 text-sm text-muted">Loading Home page content…</p>}
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{conflict}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Reload latest
          </button>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {sections && !loading && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-8">
          {/* Hero Slides */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-dark">Hero Banners</h2>
              <button
                type="button"
                disabled={sections.hero.slides.length >= 6}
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
                className="rounded-lg border border-admin-line px-3 py-1.5 text-xs font-semibold text-dark hover:bg-admin-page disabled:opacity-50"
              >
                Add Slide
              </button>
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
                        <label className="flex items-center gap-1.5 text-xs text-dark">
                          <input
                            type="checkbox"
                            checked={slide.enabled}
                            onChange={(e) => updateSlide(idx, { enabled: e.target.checked })}
                          />
                          Active
                        </label>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setSections({
                              ...sections,
                              hero: { ...sections.hero, slides: swap(sections.hero.slides, idx, idx - 1) },
                            })
                          }
                          className="rounded border border-admin-line px-2 py-1 text-xs disabled:opacity-40"
                        >
                          Move Up
                        </button>
                        <button
                          type="button"
                          disabled={idx === sections.hero.slides.length - 1}
                          onClick={() =>
                            setSections({
                              ...sections,
                              hero: { ...sections.hero, slides: swap(sections.hero.slides, idx, idx + 1) },
                            })
                          }
                          className="rounded border border-admin-line px-2 py-1 text-xs disabled:opacity-40"
                        >
                          Move Down
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSections({
                              ...sections,
                              hero: {
                                ...sections.hero,
                                slides: sections.hero.slides.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          className="rounded border border-danger/30 px-2 py-1 text-xs text-danger hover:bg-danger/10"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted">Tagline</span>
                        <input
                          type="text"
                          maxLength={60}
                          value={slide.tagline}
                          onChange={(e) => updateSlide(idx, { tagline: e.target.value })}
                          className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted">Headline</span>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          value={slide.headline}
                          onChange={(e) => updateSlide(idx, { headline: e.target.value })}
                          className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted">Description</span>
                      <textarea
                        rows={2}
                        maxLength={280}
                        value={slide.text}
                        onChange={(e) => updateSlide(idx, { text: e.target.value })}
                        className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                      />
                    </label>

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
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted">Primary Button Label</span>
                        <input
                          type="text"
                          maxLength={40}
                          value={slide.buttons[0]?.label ?? ''}
                          onChange={(e) => {
                            const label = e.target.value;
                            const href = slide.buttons[0]?.href ?? '/products';
                            updateSlide(idx, {
                              buttons: label ? [{ label, href }, ...slide.buttons.slice(1)] : slide.buttons.slice(1),
                            });
                          }}
                          className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted">Primary Button Link</span>
                        <input
                          type="text"
                          maxLength={240}
                          value={slide.buttons[0]?.href ?? ''}
                          onChange={(e) => {
                            const href = e.target.value;
                            const label = slide.buttons[0]?.label ?? 'Shop Now';
                            updateSlide(idx, {
                              buttons: [{ label, href }, ...slide.buttons.slice(1)],
                            });
                          }}
                          className="w-full rounded-lg border border-admin-line px-3 py-1.5 font-mono text-sm"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Brand Story */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-dark">Brand Story</h2>
              <label className="flex items-center gap-2 text-sm text-dark">
                <input
                  type="checkbox"
                  checked={sections.story.enabled}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      story: { ...sections.story, enabled: e.target.checked },
                    })
                  }
                />
                Show on storefront
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Section Title</span>
              <input
                type="text"
                maxLength={120}
                value={sections.story.title}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    story: { ...sections.story, title: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Story Narrative</span>
              <textarea
                rows={4}
                maxLength={1500}
                value={sections.story.text}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    story: { ...sections.story, text: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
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
          </section>

          {/* Brand Values */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-dark">Brand Values</h2>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-dark">
                  <input
                    type="checkbox"
                    checked={sections.values.enabled}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        values: { ...sections.values, enabled: e.target.checked },
                      })
                    }
                  />
                  Show on storefront
                </label>
                <button
                  type="button"
                  disabled={sections.values.items.length >= 4}
                  onClick={() =>
                    setSections({
                      ...sections,
                      values: {
                        ...sections.values,
                        items: [...sections.values.items, { title: 'Craftsmanship', text: '' }],
                      },
                    })
                  }
                  className="rounded-lg border border-admin-line px-3 py-1.5 text-xs font-semibold text-dark hover:bg-admin-page disabled:opacity-50"
                >
                  Add Value
                </button>
              </div>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Values Section Title</span>
              <input
                type="text"
                maxLength={120}
                value={sections.values.title}
                onChange={(e) =>
                  setSections({
                    ...sections,
                    values: { ...sections.values, title: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              {sections.values.items.map((item, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-admin-line p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted">Value {idx + 1}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSections({
                          ...sections,
                          values: {
                            ...sections.values,
                            items: sections.values.items.filter((_, i) => i !== idx),
                          },
                        })
                      }
                      className="text-xs text-danger hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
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
                    className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                  />
                  <textarea
                    rows={2}
                    maxLength={240}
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
                    className="w-full rounded-lg border border-admin-line px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Storefront Sections & Newsletter */}
          <section className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            <h2 className="text-lg font-semibold text-dark">Storefront Sections &amp; Newsletter</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Categories Section Title</span>
                <input
                  type="text"
                  maxLength={120}
                  value={sections.categories.title}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      categories: { ...sections.categories, title: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 pt-5 text-sm text-dark">
                <input
                  type="checkbox"
                  checked={sections.categories.enabled}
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
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Newsletter Heading</span>
                <input
                  type="text"
                  maxLength={120}
                  value={sections.newsletter.title}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      newsletter: { ...sections.newsletter, title: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Newsletter Subtitle</span>
                <input
                  type="text"
                  maxLength={240}
                  value={sections.newsletter.text}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      newsletter: { ...sections.newsletter, text: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
                />
              </label>
            </div>
          </section>

          <div className="flex items-center justify-between rounded-xl border border-admin-line bg-white p-4">
            <span className="text-xs text-muted">Revision {revision}</span>
            <button
              type="submit"
              disabled={saving || !dirty}
              className="rounded-lg bg-navy px-6 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Home Page'}
            </button>
          </div>
        </form>
      )}

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
