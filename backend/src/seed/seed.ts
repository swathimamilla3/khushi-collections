import { AttributeModel, createAttribute } from '../modules/catalogue/attribute.js';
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
  children?: SeedCategory[];
}

const categories: SeedCategory[] = [
  {
    name: 'Kanjivaram & Silk',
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
    children: [{ name: 'Jamdani Handloom' }, { name: 'Block Printed Cotton' }],
  },
  { name: 'Pure Linen' },
  { name: 'Sheer Organza' },
  { name: 'Festive Lehengas', children: [{ name: 'Bridal Lehengas' }] },
  { name: 'Designer Blouses' },
  { name: 'Heritage Accessories' },
];

const categoryImages: Record<string, string> = {
  'Kanjivaram & Silk': '/images/silk-kanjivaram.svg',
  'Wedding Silk': '/images/silk-kanjivaram.svg',
  'Bridal Kanjivaram': '/images/silk-kanjivaram.svg',
  'Reception Silk': '/images/silk-kanjivaram.svg',
  'Soft Silk': '/images/silk-kanjivaram.svg',
  'Handloom Cotton': '/images/cotton-handloom.svg',
  'Jamdani Handloom': '/images/cotton-handloom.svg',
  'Block Printed Cotton': '/images/cotton-handloom.svg',
  'Pure Linen': '/images/linen-weave.svg',
  'Sheer Organza': '/images/organza-floral.svg',
  'Festive Lehengas': '/images/bridal-lehenga.svg',
  'Bridal Lehengas': '/images/bridal-lehenga.svg',
  'Designer Blouses': '/images/designer-blouse.svg',
  'Heritage Accessories': '/images/heritage-accessories.svg',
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
  '/images/silk-kanjivaram.svg',
  '/images/cotton-handloom.svg',
  '/images/linen-weave.svg',
  '/images/organza-floral.svg',
  '/images/bridal-lehenga.svg',
  '/images/designer-blouse.svg',
  '/images/heritage-accessories.svg',
];
const image = (n: number) => galleryImages[n % galleryImages.length] ?? '/images/silk-kanjivaram.svg';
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

const sampleHome = {
  hero: {
    slides: [
      {
        tagline: 'Heritage Atelier · Autumn-Winter',
        headline: 'Woven in Pure Gold & Mulberry Silk',
        text: 'Heirloom Kanjivaram, Banarasi brocade, and handspun weaves crafted directly with master artisan clusters.',
        background: { url: '/images/hero-editorial.svg', alt: 'Royal mulberry silk weave backdrop' },
        floating: [
          { url: '/images/silk-kanjivaram.svg', alt: 'Kanjivaram silk drape' },
          { url: '/images/bridal-lehenga.svg', alt: 'Bridal lehenga craftsmanship' },
        ],
        buttons: [{ label: 'Shop New Arrivals', href: '/products?flag=new-arrival' }, { label: 'All Products', href: '/products' }],
      },
      {
        tagline: 'Artisanal Handloom Edit',
        headline: 'Breathable Jamdani & Pure Linen',
        text: 'Featherlight organic cottons and sunlit linens loomed for effortless grace from morning to dusk.',
        background: { url: '/images/hero-handloom.svg', alt: 'Handloom cotton and linen collection' },
        buttons: [{ label: 'Shop Festive', href: '/products?flag=festive' }],
      },
      {
        tagline: 'Bridal Trousseau',
        headline: 'Bespoke Bridal & Reception Couture',
        background: { url: '/images/bridal-lehenga.svg', alt: 'Bridal couture weave' },
      },
      { enabled: false, headline: 'A switched-off slide' },
    ],
  },
  story: {
    title: 'From Master Looms to Your Wardrobe',
    text: 'Every drape begins on a traditional wooden pit-loom in Kanchipuram, Varanasi, or Chanderi, where families have guarded zari and natural-dye secrets for generations.\n\nWe partner directly with over 140 weaving households so every piece honours the artisan and endures as an heirloom.',
    image: { url: '/images/artisan-loom.svg', alt: 'Master handloom weaver craft' },
    steps: [
      { title: 'Pure Silk & Natural Fibres', text: 'Ethically sourced mulberry silk, handspun khadi cotton, and breathable European-grade linen.' },
      { title: 'Hand-Loomed Precision', text: 'Each pallu and korvai border takes 12 to 28 days of patient shuttle work by master weavers.' },
      { title: 'Heirloom Finishing', text: 'Silk-mark certified, hand-tasselled, and inspected stitch by stitch before reaching your doorstep.' },
    ],
  },
  social: {
    entries: [
      { image: { url: '/images/silk-kanjivaram.svg', alt: 'Kanjivaram silk edit' }, href: '/products?flag=bestseller' },
      { image: { url: '/images/cotton-handloom.svg', alt: 'Jamdani handloom edit' }, href: '/products?flag=new-arrival' },
      { image: { url: '/images/linen-weave.svg', alt: 'Pure linen edit' }, href: '/products?flag=featured' },
      { image: { url: '/images/organza-floral.svg', alt: 'Sheer organza edit' }, href: '/products?flag=trending' },
      { image: { url: '/images/bridal-lehenga.svg', alt: 'Bridal lehenga edit' }, href: '/products?flag=festive' },
      { image: { url: '/images/designer-blouse.svg', alt: 'Designer blouse edit' }, href: '/products' },
    ],
  },
  values: {
    items: [
      { title: '100% Handloom Certified', text: 'Authentic weaves verified for pure yarn count and genuine zari.' },
      { title: 'Fair Artisan Pay', text: 'Direct loom-to-wardrobe sourcing with transparent weaver wages.' },
      { title: 'Complimentary Fall & Pico', text: 'Thoughtful finishing ready for your special occasion.' },
      { title: 'Insured Pan-India Delivery', text: 'Carefully boxed in breathable muslin wraps with live tracking.' },
    ],
  },
  newsletter: { text: 'Receive private previews of limited loom releases, trunk shows, and textile stories.' },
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
          name: node.name, slug, parent, level: at(['main', 'sub', 'child'], depth), order, image: categoryImages[node.name] ?? image(order),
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
      brand: 'Khushi Heritage Atelier',
      description: `Handcrafted ${fabric.toLowerCase()} drape in ${weave} style with delicate zari detailing, paired with a matching unstitched blouse piece.`,
      category: at(leaves, n),
      fabric,
      zariType: at(['None', 'Tested', 'Pure'], n),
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
      searchHints: ['kanjivaram', 'silk', 'cotton', 'linen', 'lehenga'],
      contact: { email: 'concierge@khushicollections.in', phone: '+91 80 4123 9800', address: '14 Heritage Walk, Indiranagar, Bengaluru' },
      social: {
        instagram: 'https://instagram.com',
        youtube: 'https://youtube.com',
        whatsapp: 'https://whatsapp.com',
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
      heroTitle: 'The House of Heritage Weaves',
      heroSubtitle: 'Celebrating India’s living handloom traditions with contemporary luxury.',
      heritageTitle: 'Our Craft & Provenance',
      heritageBodyHtml: '<p>Founded to preserve regional weaving clusters, every saree and ensemble is woven on traditional pit looms using ethically sourced mulberry silk, organic cotton, and pure zari.</p>',
      artisanTitle: 'Artisan Partnerships',
      artisanBodyHtml: '<p>We collaborate directly with over 140 master weaver families across Kanchipuram, Varanasi, Chanderi, and Mangalagiri, ensuring fair compensation and zero middlemen.</p>',
      storyTitle: 'Our Promise',
      storyBodyHtml: '<p>Each garment undergoes a multi-point craft inspection, arrives wrapped in breathable unbleached muslin, and carries a certificate of handloom provenance.</p>',
      footerNote: 'Visit our Indiranagar studio or connect with our styling concierge for bridal trousseau appointments.',
      isPlaceholder: false,
    });
    created += 1;
  }

  const policyBodies: Record<(typeof POLICY_SLUGS)[number], string> = {
    shipping: '<p>All ready-to-ship orders dispatch within 24–48 business hours with complimentary insured pan-India shipping. International orders arrive in 6–9 business days via DHL Express.</p>',
    returns: '<p>Unused garments with original handloom tags intact may be exchanged or returned within 7 days of delivery. Custom-tailored blouses and bridal couture are final sale.</p>',
    'fabric-care': '<p>Dry-clean pure silk and zari weaves only. Store in breathable unbleached cotton or muslin bags away from direct sunlight, and refold along opposite creases every four months.</p>',
    'privacy-policy': '<p>We respect your privacy and use your contact and shipping information solely to fulfil orders, provide styling support, and send updates you explicitly opt into.</p>',
    'terms-conditions': '<p>By placing an order with Khushi Collections, you agree to our transparent pricing, artisan slight-variation guarantee inherent to handwoven textiles, and standard dispute resolution terms.</p>',
  };

  for (const policySlug of POLICY_SLUGS) {
    if (await StaticPageModel.exists({ _id: policySlug })) continue;
    const title = PLACEHOLDER_POLICY_TITLES[policySlug];
    await saveStaticPage({
      slug: policySlug,
      title,
      bodyHtml: policyBodies[policySlug],
      isPlaceholder: false,
    });
    created += 1;
  }

  if (!(await FaqModel.exists({}))) {
    const sampleFaqs = [
      { category: 'Orders & Shipping', question: 'How long does domestic and international delivery take?', answerHtml: '<p>Ready-to-ship pieces arrive within 3–5 business days across India and 6–9 business days internationally with full transit insurance.</p>', order: 1 },
      { category: 'Orders & Shipping', question: 'How can I track my order after dispatch?', answerHtml: '<p>Use the Track Order page with your order number and email, or click the live courier link in your dispatch confirmation.</p>', order: 2 },
      { category: 'Saree Care', question: 'How should I store pure Kanjivaram and Banarasi silk sarees?', answerHtml: '<p>Wrap each saree individually in pure muslin cloth, avoid plastic covers, and refold every few months to keep zari borders supple.</p>', order: 1 },
      { category: 'Saree Care', question: 'Do sarees include a matching blouse piece?', answerHtml: '<p>Yes, every 5.5 m saree includes an attached 0.8 m coordinated unstitched blouse fabric unless noted otherwise on the product page.</p>', order: 2 },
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
        coverImage: '/images/silk-kanjivaram.svg',
        status: 'published' as const,
      },
      {
        title: 'Choosing Breathable Handlooms: Jamdani Cotton vs. Pure Linen',
        slug: 'choosing-breathable-handlooms-jamdani-linen',
        excerpt: 'A practical styling and climate guide to selecting featherlight summer weaves.',
        bodyHtml: '<p>High-count Jamdani cotton offers crisp architectural drape for all-day wear, while pure spun linen softens with every wash for effortless coastal and studio styling.</p>',
        author: 'Aarav Kulkarni',
        tags: ['handloom', 'cotton', 'linen', 'guide'],
        coverImage: '/images/cotton-handloom.svg',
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
