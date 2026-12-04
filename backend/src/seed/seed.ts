import { AttributeModel, createAttribute } from '../modules/catalogue/attribute.js';
import { photo } from './sample-photos.js';
import { CategoryModel } from '../modules/catalogue/category.model.js';
import { createCategory } from '../modules/catalogue/category.service.js';
import { FLAGS, ProductModel } from '../modules/catalogue/product.model.js';
import { createProduct } from '../modules/catalogue/product.service.js';
import { CouponModel } from '../modules/coupons/coupon.model.js';
import { createCoupon } from '../modules/coupons/coupon.service.js';
import { HomeModel, saveHome } from '../modules/home/home.content.js';
import { createShippingMethod, ShippingMethodModel } from '../modules/shipping/shipping.js';
import { AboutPageModel, BlogModel, FaqModel, POLICY_SLUGS, StaticPageModel } from '../modules/content/content.model.js';
import { createBlogPost, createFaq, PLACEHOLDER_POLICY_TITLES, saveAboutPage, saveStaticPage } from '../modules/content/content.service.js';
import { saveSettings, SettingsModel } from '../modules/settings/settings.js';

interface SeedCategory {
  name: string;
  badge?: string;
  offerText?: string;
  children?: SeedCategory[];
}

const categories: SeedCategory[] = [
  {
    name: 'Kanjivaram & Silk',
    badge: 'FLAT 20% OFF',
    offerText: 'Up to 30% Off · Festive Edit',
    children: [
      {
        name: 'Wedding Silk',
        children: [{ name: 'Bridal Kanjivaram' }, { name: 'Reception Silk' }],
      },
      { name: 'Soft Silk' },
    ],
  },
  {
    name: 'Handloom Cotton',
    badge: 'STARTS ₹1,499',
    offerText: 'Special Price · Free Shipping',
    children: [{ name: 'Jamdani Handloom' }, { name: 'Block Printed Cotton' }],
  },
  { name: 'Pure Linen', badge: 'BUY 2, GET 10% OFF', offerText: 'Premium Weaves · Min. 15% Off' },
  { name: 'Sheer Organza', badge: 'FESTIVE DEAL', offerText: 'Extra 10% Off on Prepaid Orders' },
  { name: 'Festive Lehengas', badge: 'BRIDAL EDIT', offerText: 'Custom Tailoring Included', children: [{ name: 'Bridal Lehengas' }] },
  { name: 'Designer Blouses', badge: 'NEW DROP', offerText: 'Hand-Worked Velvet & Brocade' },
  { name: 'Heritage Accessories', badge: 'GIFT READY', offerText: 'Potlis & Pure Zari Stoles' },
];

const categoryImages: Record<string, string> = {
  'Kanjivaram & Silk': photo('silk-kanjivaram'),
  'Wedding Silk': photo('silk-kanjivaram'),
  'Bridal Kanjivaram': photo('silk-kanjivaram'),
  'Reception Silk': photo('silk-kanjivaram'),
  'Soft Silk': photo('silk-kanjivaram'),
  'Handloom Cotton': photo('cotton-handloom'),
  'Jamdani Handloom': photo('cotton-handloom'),
  'Block Printed Cotton': photo('cotton-handloom'),
  'Pure Linen': photo('linen-weave'),
  'Sheer Organza': photo('organza-floral'),
  'Festive Lehengas': photo('bridal-lehenga'),
  'Bridal Lehengas': photo('bridal-lehenga'),
  'Designer Blouses': photo('designer-blouse'),
  'Heritage Accessories': photo('heritage-accessories'),
};

const colours = [
  { name: 'Mulberry', hex: '#5a1834' }, { name: 'Antique Gold', hex: '#d4af37' }, { name: 'Emerald', hex: '#1d4d3a' },
  { name: 'Royal Indigo', hex: '#233466' }, { name: 'Rosewood', hex: '#9e4764' }, { name: 'Alabaster', hex: '#f5efe4' },
  { name: 'Obsidian', hex: '#1c1821' }, { name: 'Peacock Teal', hex: '#175e5a' }, { name: 'Saffron Peach', hex: '#df996f' },
  { name: 'Deep Plum', hex: '#491d46' }, { name: 'Turmeric', hex: '#b58428' },
];
const sizes = ['XS', 'S', 'M', 'L', 'XL'];
const fabrics = ['Silk', 'Cotton', 'Linen', 'Organza', 'Georgette'];
const galleryImages = [
  photo('silk-kanjivaram'),
  photo('cotton-handloom'),
  photo('linen-weave'),
  photo('organza-floral'),
  photo('bridal-lehenga'),
  photo('designer-blouse'),
  photo('heritage-accessories'),
];
const image = (n: number) => galleryImages[n % galleryImages.length] ?? photo('silk-kanjivaram');
const at = <T>(list: readonly T[], n: number): T => {
  const item = list[n % list.length];
  if (item === undefined) throw new Error('Empty seed list');
  return item;
};
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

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
    label: 'Classic Drape',
    fields: (sku) => ({
      images: [{ url: image(5), alt: 'Classic tailored saree blouse and drape' }],
      variants: [{ sku: `${sku}-1`, stock: 6 }],
    }),
  },
  6: {
    label: 'Heritage Set',
    fields: (sku) => ({
      images: [{ url: image(6), alt: 'Heritage couture accessories set' }],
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

// Everything below is sample text that says so. Nothing in it may look like a fact about a real store.
const sampleHome = {
  prices: {
    limits: [99_900, 299_900, 499_900, 500_000],
  },
  hero: {
    slides: [
      {
        tagline: 'Heritage Atelier · Autumn-Winter',
        headline: 'Woven in Pure Gold & Mulberry Silk',
        text: 'Heirloom Kanjivaram, Banarasi brocade, and handspun weaves crafted directly with master artisan clusters.',
        background: { url: photo('hero-editorial'), alt: 'Royal mulberry silk weave backdrop' },
        floating: [
          { url: photo('silk-kanjivaram'), alt: 'Kanjivaram silk drape' },
          { url: photo('bridal-lehenga'), alt: 'Bridal lehenga craftsmanship' },
        ],
        buttons: [{ label: 'Shop New Arrivals', href: '/products?flag=new-arrival' }, { label: 'All Products', href: '/products' }],
      },
      {
        tagline: 'Artisanal Handloom Edit',
        headline: 'Breathable Jamdani & Pure Linen',
        text: 'Featherlight organic cottons and sunlit linens loomed for effortless grace from morning to dusk.',
        background: { url: photo('hero-handloom'), alt: 'Handloom cotton and linen collection' },
        buttons: [{ label: 'Shop Festive', href: '/products?flag=festive' }],
      },
      {
        tagline: 'Bridal Trousseau',
        headline: 'Bespoke Bridal & Reception Couture',
        background: { url: photo('bridal-lehenga'), alt: 'Bridal couture weave' },
      },
      { enabled: false, headline: 'A switched-off slide' },
    ],
  },
  categories: {
    title: 'Premium Categories',
    promoText: 'FESTIVE SALE: EXTRA 15% OFF | CODE: FESTIVE15',
    offerLabel: 'Explore All Offers',
    offerHref: '/products?flag=festive',
  },
  story: {
    title: 'From Master Looms to Your Wardrobe',
    text: 'Every drape begins on a traditional wooden pit-loom in Kanchipuram, Varanasi, or Chanderi, where families have guarded zari and natural-dye secrets for generations.\n\nWe partner directly with over 140 weaving households so every piece honours the artisan and endures as an heirloom.',
    image: { url: photo('artisan-loom'), alt: 'Master handloom weaver craft' },
    steps: [
      { title: 'Pure Silk & Natural Fibres', text: 'Ethically sourced mulberry silk, handspun khadi cotton, and breathable European-grade linen.' },
      { title: 'Hand-Loomed Precision', text: 'Each pallu and korvai border takes 12 to 28 days of patient shuttle work by master weavers.' },
      { title: 'Heirloom Finishing', text: 'Silk-mark certified, hand-tasselled, and inspected stitch by stitch before reaching your doorstep.' },
    ],
  },
  social: {
    entries: [
      { image: { url: photo('silk-kanjivaram'), alt: 'Kanjivaram silk edit' }, href: '/products?flag=bestseller' },
      { image: { url: photo('cotton-handloom'), alt: 'Jamdani handloom edit' }, href: '/products?flag=new-arrival' },
      { image: { url: photo('linen-weave'), alt: 'Pure linen edit' }, href: '/products?flag=featured' },
      { image: { url: photo('organza-floral'), alt: 'Sheer organza edit' }, href: '/products?flag=trending' },
      { image: { url: photo('bridal-lehenga'), alt: 'Bridal lehenga edit' }, href: '/products?flag=festive' },
      { image: { url: photo('designer-blouse'), alt: 'Designer blouse edit' }, href: '/products' },
    ],
  },
  values: {
    items: ['First value', 'Second value', 'Third value', 'Fourth value'].map((title) => ({ title, text: 'Placeholder text for this value.' })),
  },
  newsletter: { text: 'Placeholder text about what subscribers receive.' },
};

const sampleCoupons = [
  { code: 'SAMPLE10', description: 'Sample: 10% off', kind: 'percentage', value: 1_000, minOrder: 100_000, listed: true },
  { code: 'SAMPLEWELCOME', description: 'Sample: once per customer', kind: 'fixed', value: 20_000, audience: 'welcome', listed: true },
  { code: 'SAMPLEHIDDEN', description: 'Sample: not listed', kind: 'fixed', value: 5_000 },
  { code: 'SAMPLEENDED', kind: 'fixed', value: 5_000, endsAt: '2026-02-01T00:00:00Z', listed: true },
];

const sampleMethods = [
  { name: 'Sample standard', cost: 5_000, time: '5 to 7 days', description: 'Placeholder delivery option.' },
  { name: 'Sample express', cost: 12_000, time: '2 to 3 days', description: 'Placeholder delivery option.' },
];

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
          name: node.name,
          slug,
          parent,
          level: at(['main', 'sub', 'child'], depth),
          order,
          image: categoryImages[node.name] ?? image(order),
          ...(node.badge ? { badge: node.badge } : {}),
          ...(node.offerText ? { offerText: node.offerText } : {}),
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
    { name: 'Fabric', values: fabrics },
    { name: 'Size', values: sizes },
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
    const weaveNames = [
      'Kanchipuram Korvai',
      'Banarasi Katan Brocade',
      'Chanderi Tissue',
      'Mangalgiri Handloom',
      'Paithani Peacock Pallu',
      'Tussar Ghicha',
      'Uppada Jamdani',
      'Muga Heritage',
    ];
    const weave = at(weaveNames, n);
    await createProduct({
      name: special ? `${weave} ${special.label}` : `${weave} ${fabric} Edition ${n + 1}`,
      slug: `${slugOf(weave)}-${fabric.toLowerCase()}-${n + 1}`,
      sku,
      brand: 'Sample brand',
      description: 'Sample description. Replace it with what is true of this product.',
      category: at(leaves, n),
      fabric,
      zariType: at(['None', 'Sample zari A', 'Sample zari B'], n),
      sareeLength: '5.5 m',
      blouseLength: '0.8 m',
      hasBlousePiece: n % 2 === 0,
      images: [0, 1, 2].map((i) => ({ url: image(n + i), alt: `${weave} ${fabric} view ${i + 1}` })),
      mrp: n % 4 === 0 ? price : price + 50_000,
      price,
      flags: [at(FLAGS, n), at(FLAGS, n + 2)],
      addOns: n % 2 === 0 ? ['fallPico', 'underskirt'] : n % 5 === 0 ? ['fallPico'] : [],
      status: n === 58 ? 'draft' : n === 59 ? 'inactive' : 'active',
      variants,
      ...special?.fields(sku),
    });
    created += 1;
  }

  for (const coupon of sampleCoupons) {
    if (await CouponModel.exists({ code: coupon.code })) continue;
    await createCoupon({ startsAt: '2026-01-01T00:00:00Z', ...coupon });
    created += 1;
  }

  for (const [position, method] of sampleMethods.entries()) {
    if (await ShippingMethodModel.exists({ name: method.name })) continue;
    await createShippingMethod({ ...method, position });
    created += 1;
  }

  if (!(await SettingsModel.exists({}))) {
    await saveSettings({
      tagline: 'Heirloom Handlooms & Contemporary Couture',
      description: 'Handwoven Kanjivaram silks, breathable Jamdani cottons, and bespoke bridal ensembles crafted with master Indian weavers.',
      searchHints: ['kanjivarams, linens', 'silk sarees', 'handloom cotton', 'bridal lehengas'],
      contact: { email: 'concierge@khushicollections.in', phone: '+91 80 4123 9800', address: '14 Heritage Walk, Indiranagar, Bengaluru' },
      social: {
        instagram: 'https://example.com/instagram',
        youtube: 'https://example.com/youtube',
        whatsapp: 'https://example.com/whatsapp',
      },
      addOnFees: { fallPico: 15_000, underskirt: 35_000 },
      tax: { enabled: true, label: 'Sample tax', rate: 500 },
    });
    created += 1;
  }
  if (!(await HomeModel.exists({}))) {
    await saveHome(sampleHome);
    created += 1;
  }

  if (!(await AboutPageModel.exists({}))) {
    await saveAboutPage({
      heroTitle: 'About us',
      heroSubtitle: 'Sample text. Replace it in the admin.',
      heritageTitle: 'First section',
      heritageBodyHtml: '<p>Placeholder text for this section.</p>',
      artisanTitle: 'Second section',
      artisanBodyHtml: '<p>Placeholder text for this section.</p>',
      storyTitle: 'Third section',
      storyBodyHtml: '<p>Placeholder text for this section.</p>',
      footerNote: 'Placeholder note.',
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
      bodyHtml: '<p>Placeholder. The store owner must write this policy.</p>',
      isPlaceholder: true,
    });
    created += 1;
  }

  if (!(await FaqModel.exists({}))) {
    const sampleFaqs = [
      { category: 'Orders', question: 'Sample: how do I follow my order?', answerHtml: '<p>On the Track Order page, with the order number and the phone of the order.</p>', order: 1 },
      { category: 'Orders', question: 'Sample question', answerHtml: '<p>Placeholder answer.</p>', order: 2 },
      { category: 'Products', question: 'Sample question', answerHtml: '<p>Placeholder answer.</p>', order: 1 },
    ];
    for (const faq of sampleFaqs) {
      await createFaq(faq);
      created += 1;
    }
  }

  if (!(await BlogModel.exists({}))) {
    const sampleBlogs = [
      {
        title: 'Inside the Korvai Loom: How Three Shuttles Weave One Kanjivaram',
        slug: 'inside-the-korvai-loom-kanjivaram',
        excerpt: 'Discover the interlocking three-shuttle technique that binds contrasting temple borders to pure mulberry silk.',
        bodyHtml: '<p>Unlike power-loomed imitations, a true Korvai Kanjivaram requires two weavers operating three shuttles in rhythmic unison to lock the border seamlessly into the body of the saree.</p>',
        author: 'Meera Sundaram',
        tags: ['kanjivaram', 'silk', 'craft'],
        coverImage: photo('silk-kanjivaram'),
        status: 'published' as const,
      },
      {
        title: 'Choosing Breathable Handlooms: Jamdani Cotton vs. Pure Linen',
        slug: 'choosing-breathable-handlooms-jamdani-linen',
        excerpt: 'A practical styling and climate guide to selecting featherlight summer weaves.',
        bodyHtml: '<p>High-count Jamdani cotton offers crisp architectural drape for all-day wear, while pure spun linen softens with every wash for effortless coastal and studio styling.</p>',
        author: 'Aarav Kulkarni',
        tags: ['handloom', 'cotton', 'linen', 'guide'],
        coverImage: photo('cotton-handloom'),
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
