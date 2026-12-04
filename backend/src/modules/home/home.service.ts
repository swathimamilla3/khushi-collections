import { publicMainCategories } from '../catalogue/category.service.js';
import { listProducts } from '../catalogue/product.service.js';
import { readHome, ROW_FLAGS } from './home.content.js';

type Report = (section: string, err?: unknown) => void;

const ROW_SIZE = '8';

/** Everything the home page shows. Disabled and empty sections are null or left out. */
export async function homePage(report: Report) {
  const home = await readHome((section) => report(section));

  /** A failed section is marked, so that the others are still shown. */
  const load = async <T>(section: string, work: () => Promise<T[]>) => {
    try {
      return { status: 'ok' as const, items: await work() };
    } catch (err) {
      report(section, err);
      return { status: 'error' as const, items: [] };
    }
  };

  const [categories, ...rows] = await Promise.all([
    home.categories?.enabled
      ? load('categories', publicMainCategories).then((r) => ({
          title: home.categories?.title ?? '',
          promoText: home.categories?.promoText ?? '',
          offerLabel: home.categories?.offerLabel ?? '',
          offerHref: home.categories?.offerHref ?? null,
          ...r,
        }))
      : null,
    ...ROW_FLAGS.map(async (flag) => {
      const row = home[flag];
      if (!row?.enabled) return null;
      const result = await load(flag, async () => (await listProducts({ flag, pageSize: ROW_SIZE })).items);
      return { flag, title: row.title, ...result };
    }),
  ]);
  const hasContent = (section: { status: string; items: unknown[] } | null) =>
    section !== null && (section.status === 'error' || section.items.length > 0);

  const { hero, prices, story, social, values, newsletter } = home;
  const slides = hero?.enabled ? hero.slides.filter((s) => s.enabled) : [];
  return {
    slides: slides.map(({ tagline, headline, text, background, floating, buttons }) => ({
      tagline, headline, text, background, floating, buttons,
    })),
    prices: prices?.enabled && prices.limits.length > 0 ? { title: prices.title, limits: prices.limits } : null,
    categories: hasContent(categories) ? categories : null,
    rows: rows.filter(hasContent),
    story:
      story?.enabled && (story.title || story.text || story.steps.length > 0)
        ? { title: story.title, text: story.text, image: story.image, steps: story.steps }
        : null,
    social: social?.enabled && social.entries.length > 0 ? { title: social.title, entries: social.entries } : null,
    values: values?.enabled && values.items.length > 0 ? { title: values.title, items: values.items } : null,
    newsletter: newsletter?.enabled ? { title: newsletter.title, text: newsletter.text } : null,
  };
}
