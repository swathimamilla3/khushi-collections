/** The Cloudinary account that holds the sample photographs; the content security policy allows it. */
export const SAMPLE_CLOUD = 'https://res.cloudinary.com/wonz3yl1/';

/** Generated sample photographs (no real people or goods), kept in the store's Cloudinary account. Replace them before opening. */
const photos = {
  'artisan-loom': 'v1796364356/samples/cc7e047e-d6c1-4a98-b4f5-2298bc1ecdb7',
  'bridal-lehenga': 'v1796364357/samples/6432c75e-ffa3-4c50-944d-f7d9ce275038',
  'cotton-handloom': 'v1796364359/samples/ba040d48-8b8e-421a-9ac4-12dbdf21e0bb',
  'designer-blouse': 'v1796364360/samples/93eec93a-ab7c-40cd-89d2-0a66661c16b8',
  'heritage-accessories': 'v1796364361/samples/a943cd17-bcd2-49fb-8784-3ed0ff537df0',
  'hero-editorial': 'v1796364363/samples/11f11312-ff8a-4eb7-8385-b1853ff7b453',
  'hero-handloom': 'v1796364364/samples/287aacd0-1107-4b34-910b-5a7a191aaaf5',
  'linen-weave': 'v1796364365/samples/de4ea8be-4f85-4fcf-acc1-bb1bc88ba653',
  'organza-floral': 'v1796364366/samples/65c62f9a-f181-4e43-8aeb-206783e4b7f5',
  'silk-kanjivaram': 'v1796364368/samples/261bd9fb-3104-470e-9755-c9c476f3b5d3',
} as const;
export const photo = (name: keyof typeof photos) => `${SAMPLE_CLOUD}image/upload/f_auto,q_auto,c_limit,w_1200/${photos[name]}`;
