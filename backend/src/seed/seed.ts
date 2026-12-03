import { AttributeModel, createAttribute } from '../modules/catalogue/attribute.js';
import { CategoryModel } from '../modules/catalogue/category.model.js';
import { createCategory } from '../modules/catalogue/category.service.js';
import { FLAGS, ProductModel } from '../modules/catalogue/product.model.js';
import { createProduct } from '../modules/catalogue/product.service.js';
import { HomeModel, saveHome } from '../modules/home/home.content.js';
import { AboutPageModel, BlogModel, FaqModel, POLICY_SLUGS, StaticPageModel } from '../modules/content/content.model.js';
import { createBlogPost, createFaq, PLACEHOLDER_POLICY_TITLES, saveAboutPage, saveStaticPage } from '../modules/content/content.service.js';
import { saveSettings, SettingsModel } from '../modules/settings/settings.js';

interface SeedCategory {
  name: string;
  children?: SeedCategory[];
}

const categories: SeedCategory[] = [
  { name: 'Sample Silk', children: [{ name: 'Sample Wedding Silk', children: [{ name: 'Sample Bridal Silk' }, { name: 'Sample Reception Silk' }] }, { name: 'Sample Soft Silk' }] },
  { name: 'Sample Cotton', children: [{ name: 'Sample Handloom' }, { name: 'Sample Printed Cotton' }] },
  { name: 'Sample Linen' },
  { name: 'Sample Organza' },
  { name: 'Sample Lehengas', children: [{ name: 'Sample Party Lehengas' }] },
  { name: 'Sample Blouses' },
  { name: 'Sample Accessories' },
];

const colours = [
  { name: 'Maroon', hex: '#7b1e2b' }, { name: 'Gold', hex: '#c9a24b' }, { name: 'Forest', hex: '#2e5339' },
  { name: 'Indigo', hex: '#2f3c7e' }, { name: 'Rose', hex: '#c2708a' }, { name: 'Ivory', hex: '#ece4d3' },
  { name: 'Black', hex: '#222222' }, { name: 'Teal', hex: '#1f6f6b' }, { name: 'Peach', hex: '#eab08a' },
  { name: 'Plum', hex: '#5b2a55' }, { name: 'Mustard', hex: '#b9872b' },
];
const sizes = ['XS', 'S', 'M', 'L', 'XL'];
const fabrics = ['Silk', 'Cotton', 'Linen', 'Organza', 'Georgette'];
const image = (n: number) => `/placeholders/${(n % 4) + 1}.svg`;
const at = <T>(list: readonly T[], n: number): T => {
  const item = list[n % list.length];
  if (item === undefined) throw new Error('Empty seed list');
  return item;
};
const slugOf = (name: string) => name.toLowerCase().replace(/ /g, '-');

interface Special {
  label: string;
  fields: (sku: string) => Record<string, unknown>;
}

/** One product for each unusual shape a product page has to handle. Index 0 has 55 variants. */
const specials: Partial<Record<number, Special>> = {
  2: { label: 'Single Variant', fields: (sku) => ({ variants: [{ sku: `${sku}-1`, stock: 4 }] }) },
  3: {
    label: 'Sizes Without Colour',
    fields: (sku) => ({ variants: sizes.map((size, s) => ({ sku: `${sku}-${size}`, size, stock: s })) }),
  },
  4: {
    label: 'Two Colours Without Size',
    fields: (sku) => ({
      variants: [0, 1].map((c) => ({ sku: `${sku}-${c + 1}`, colour: at(colours, c), stock: 3 + c, image: image(c) })),
    }),
  },
  5: {
    label: 'Without Image',
    fields: (sku) => ({ images: [], variants: [{ sku: `${sku}-1`, stock: 6 }] }),
  },
  6: {
    label: 'Missing Image File',
    fields: (sku) => ({
      images: [{ url: '/placeholders/missing.svg', alt: '' }],
      variants: [{ sku: `${sku}-1`, stock: 6 }],
    }),
  },
  7: { label: 'Without Category', fields: () => ({ category: null }) },
  8: { label: 'With Video', fields: () => ({ videoUrl: '/placeholders/sample.webm' }) },
  9: {
    label: 'Uneven Options',
    fields: (sku) => ({
      variants: [
        { sku: `${sku}-1`, colour: at(colours, 0), size: 'S', stock: 2 },
        { sku: `${sku}-2`, colour: at(colours, 0), size: 'M', stock: 0 },
        { sku: `${sku}-3`, colour: at(colours, 1), size: 'M', stock: 5, price: 99_900, mrp: 149_900 },
        { sku: `${sku}-4`, colour: at(colours, 2), size: 'L', stock: 0 },
      ],
    }),
  },
};

const picture = (n: number, alt = '') => ({ url: image(n), alt });

const sampleHome = {
  hero: {
    slides: [
      {
        tagline: 'Sample tagline',
        headline: 'A headline for your first slide',
        text: 'Placeholder text. Say in one or two sentences what visitors will find here.',
        background: picture(0),
        floating: [picture(1), picture(2)],
        buttons: [{ label: 'Shop New Arrivals', href: '/products?flag=new-arrival' }, { label: 'All Products', href: '/products' }],
      },
      {
        tagline: 'Second sample',
        headline: 'A slide with one button and no floating images',
        text: 'Placeholder text for the second slide.',
        background: picture(3),
        buttons: [{ label: 'Shop Festive', href: '/products?flag=festive' }],
      },
      { headline: 'A slide with a headline only' },
      { enabled: false, headline: 'A switched-off slide' },
    ],
  },
  story: {
    title: 'A place for your story',
    text: 'Placeholder text. Tell visitors who you are.\n\nA second paragraph can say how you choose your products.',
    image: picture(1, 'Placeholder picture'),
    steps: ['First step', 'Second step', 'Third step'].map((title) => ({ title, text: 'Placeholder text for this step.' })),
  },
  social: {
    entries: [0, 1, 2, 3, 4, 5].map((n) => ({ image: picture(n, `Sample post ${n + 1}`), href: 'https://example.com/post' })),
  },
  values: {
    items: ['First value', 'Second value', 'Third value', 'Fourth value'].map((title) => ({ title, text: 'Placeholder text for this value.' })),
  },
  newsletter: { text: 'Placeholder text about what subscribers receive.' },
};

/** Adds what is missing and changes nothing that exists, so it can run repeatedly. */
export async function seedCatalogue(env: string): Promise<{ created: number }> {
  if (env === 'production') throw new Error('Seeding refused: it never runs in production');
  let created = 0;
  const leaves: string[] = [];

  const addCategories = async (nodes: SeedCategory[], parent: string | null, depth: number) => {
    for (const [order, node] of nodes.entries()) {
      const slug = slugOf(node.name);
      let id = (await CategoryModel.findOne({ slug }, '_id').lean())?._id.toHexString();
      if (!id) {
        const category = await createCategory({
          name: node.name, slug, parent, level: at(['main', 'sub', 'child'], depth), order, image: image(order),
        });
        id = category._id.toHexString();
        created += 1;
      }
      if (node.children) await addCategories(node.children, id, depth + 1);
      else leaves.push(id);
    }
  };
  await addCategories(categories, null, 0);

  for (const attribute of [
    { name: 'Sample Fabric', values: fabrics },
    { name: 'Sample Size', values: sizes },
  ]) {
    if (await AttributeModel.exists({ name: attribute.name })) continue;
    await createAttribute(attribute);
    created += 1;
  }

  for (let n = 0; n < 60; n++) {
    const sku = `SAMPLE-${String(n + 1).padStart(3, '0')}`;
    if (await ProductModel.exists({ sku })) continue;
    const fabric = at(fabrics, n);
    const special = specials[n];
    const price = 19_900 + ((n * 37_000) % 980_000);
    // One product has 55 variants, one is sold out, two are not public.
    const variants =
      n === 0
        ? colours.flatMap((colour, c) => sizes.map((size, s) => ({
            colour, size, sku: `${sku}-${c + 1}-${size}`, stock: (c + s) % 4, image: image(c),
          })))
        : Array.from({ length: (n % 3) + 1 }, (_, c) => ({
            colour: at(colours, n + c), sku: `${sku}-${c + 1}`, stock: n === 1 ? 0 : 3 + ((n + c) % 9), image: image(n + c),
            ...(c === 2 ? { price: price + 10_000, mrp: price + 60_000 } : {}),
          }));
    await createProduct({
      name: special ? `Sample ${special.label}` : `Sample ${fabric} Product ${n + 1}`,
      slug: `sample-${fabric.toLowerCase()}-product-${n + 1}`,
      sku,
      brand: 'Sample Brand',
      description: 'Placeholder description. Replace it with your own product text.',
      category: at(leaves, n),
      fabric,
      zariType: at(['None', 'Tested', 'Pure'], n),
      sareeLength: '5.5 m',
      blouseLength: '0.8 m',
      hasBlousePiece: n % 2 === 0,
      images: [0, 1, 2].map((i) => ({ url: image(n + i), alt: `Placeholder image ${i + 1}` })),
      mrp: n % 4 === 0 ? price : price + 50_000,
      price,
      flags: [at(FLAGS, n), at(FLAGS, n + 2)],
      status: n === 58 ? 'draft' : n === 59 ? 'inactive' : 'active',
      variants,
      ...special?.fields(sku),
    });
    created += 1;
  }

  if (!(await SettingsModel.exists({}))) {
    await saveSettings({
      tagline: 'Sample tagline',
      description: 'Khushi Collections sample description. Replace it in the store settings.',
      searchHints: ['silk', 'cotton', 'linen'],
      contact: { email: 'store@example.com', phone: '', address: '' },
      social: {
        instagram: 'https://example.com/instagram',
        youtube: 'https://example.com/youtube',
        whatsapp: 'https://example.com/whatsapp',
      },
    });
    created += 1;
  }
  if (!(await HomeModel.exists({}))) {
    await saveHome(sampleHome);
    created += 1;
  }

  if (!(await AboutPageModel.exists({}))) {
    await saveAboutPage({
      heroTitle: 'About Us (Placeholder)',
      heroSubtitle: 'Placeholder subtitle — replace with your store story before launch.',
      heritageTitle: 'Our Craft (Placeholder)',
      heritageBodyHtml: '<p>[Placeholder] Replace this section with your brand heritage and weaving story.</p>',
      artisanTitle: 'Artisan Partnerships (Placeholder)',
      artisanBodyHtml: '<p>[Placeholder] Replace this section with details about your artisans and sourcing.</p>',
      storyTitle: 'Our Promise (Placeholder)',
      storyBodyHtml: '<p>[Placeholder] Replace this section with your quality and service commitments.</p>',
      footerNote: '[Placeholder] Update this page in your store content settings before launch.',
      isPlaceholder: true,
    });
    created += 1;
  }

  for (const policySlug of POLICY_SLUGS) {
    if (await StaticPageModel.exists({ _id: policySlug })) continue;
    const title = PLACEHOLDER_POLICY_TITLES[policySlug];
    await saveStaticPage({
      slug: policySlug,
      title,
      bodyHtml: `<p><strong>[Placeholder — replace before launch]</strong></p><p>This is placeholder text for ${title}. The store owner must replace this with actual store terms, timelines, and contact details before going live.</p>`,
      isPlaceholder: true,
    });
    created += 1;
  }

  if (!(await FaqModel.exists({}))) {
    const sampleFaqs = [
      { category: 'Orders & Shipping', question: '[Placeholder] How long does delivery take?', answerHtml: '<p>[Placeholder] Replace with your shipping timeline.</p>', order: 1 },
      { category: 'Orders & Shipping', question: '[Placeholder] How can I track my order?', answerHtml: '<p>[Placeholder] Replace with your order tracking instructions.</p>', order: 2 },
      { category: 'Saree Care', question: '[Placeholder] How should I care for silk sarees?', answerHtml: '<p>[Placeholder] Replace with your garment care instructions.</p>', order: 1 },
      { category: 'Saree Care', question: '[Placeholder] Do sarees include a blouse piece?', answerHtml: '<p>[Placeholder] Replace with details about blouse pieces.</p>', order: 2 },
    ];
    for (const faq of sampleFaqs) {
      await createFaq(faq);
      created += 1;
    }
  }

  if (!(await BlogModel.exists({}))) {
    const sampleBlogs = [
      {
        title: '[Placeholder] Welcome to Our Journal',
        slug: 'placeholder-welcome-journal',
        excerpt: 'Placeholder excerpt. Replace with your own editorial summary.',
        bodyHtml: '<p>[Placeholder] Replace this article with stories about textiles, craftsmanship, and styling.</p>',
        author: 'Editorial Team',
        tags: ['placeholder', 'craft'],
        coverImage: image(0),
        status: 'published' as const,
      },
      {
        title: '[Placeholder] Guide to Choosing Handloom Fabrics',
        slug: 'placeholder-handloom-guide',
        excerpt: 'Placeholder excerpt. Replace with your fabric guide.',
        bodyHtml: '<p>[Placeholder] Replace this article with your fabric care and selection tips.</p>',
        author: 'Editorial Team',
        tags: ['placeholder', 'guide'],
        coverImage: image(1),
        status: 'published' as const,
      },
    ];
    for (const post of sampleBlogs) {
      await createBlogPost(post);
      created += 1;
    }
  }

  return { created };
}
