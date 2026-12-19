import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { Accordion } from '@shared/ui/Accordion';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button, buttonClass } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { ErrorState } from '@shared/ui/ErrorState';
import { IconButton } from '@shared/ui/IconButton';
import { Price } from '@shared/ui/Price';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useQuery } from '@tanstack/react-query';
import { Check, Heart, MapPin, Minus, Plus, ShoppingBag, Star, Truck } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { isNotFound, type ProductDetail, productQuery, type Variant } from '../api/products';
import { Gallery } from '../catalogue/Gallery';
import { OptionGroup } from '../catalogue/OptionGroup';
import { ProductRow } from '../catalogue/ProductRow';
import { chooseColour, chooseSize, colourOptions, pickVariant, sizeOptions } from '../catalogue/variants';
import { usePageTitle } from '../page-title';
import { categoryPath, paths } from '../route-map';
import { AddOnChoices } from '../cart/AddOnChoices';
import { trackAddToCart, trackViewItem } from '../store/analytics';
import { useCart, useCartActions } from '../store/cart';
import { useWishlist } from '../store/wishes';
import { NotFoundPage } from './NotFoundPage';

export function ProductPage() {
  const { slug = '' } = useParams();
  const { data, error, refetch } = useQuery(productQuery(slug));
  if (data) return <ProductView key={data.id} product={data} />;
  if (isNotFound(error)) return <NotFoundPage />;
  if (error) {
    return (
      <ErrorState
        title="This product could not be loaded"
        message="Please try again."
        actionLabel="Try again"
        onAction={() => void refetch()}
      />
    );
  }
  return (
    <div role="status" aria-label="Loading product" className="page-container grid gap-10 py-8 lg:grid-cols-2">
      <Skeleton className="aspect-3/4 rounded-card" />
      <div className="space-y-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-32" />
      </div>
    </div>
  );
}

function ProductView({ product }: { product: ProductDetail }) {
  const [params, setParams] = useSearchParams();
  const currency = usePublicConfig().data?.currency;
  usePageTitle(product.name);
  const variant = pickVariant(product.variants, params.get('variant'));

  const displayPrice = variant?.price ?? product.variants[0]?.price ?? 0;
  useEffect(() => {
    trackViewItem({
      id: product.slug || product.id,
      name: product.name,
      pricePaise: displayPrice,
      ...(currency ? { currency } : {}),
    });
  }, [product.id, product.slug, product.name, displayPrice, currency]);

  const crumbs = [
    { label: 'Home', href: paths.home },
    { label: 'Products', href: paths.products },
    ...product.categories.map((c) => ({ label: c.name, href: categoryPath(c.slug) })),
    { label: product.name },
  ];
  const images =
    variant?.image && !product.images.some((i) => i.url === variant.image)
      ? [...product.images, { url: variant.image, alt: '' }]
      : product.images;
  const select = (next: Variant) =>
    setParams({ variant: next.sku }, { replace: true, preventScrollReset: true });

  return (
    <div className="page-container py-8">
      <Breadcrumb items={crumbs} />
      <div className="mt-6 gap-10 lg:grid lg:grid-cols-2">
        <div className="min-w-0">
          <Gallery
            key={variant?.image ?? ''}
            name={product.name}
            images={images}
            initialUrl={variant?.image ?? null}
            videoUrl={product.videoUrl}
          />
        </div>
        <div className="mt-8 min-w-0 lg:mt-0">
          <p className="eyebrow text-brown">
            {product.brand && product.brand.trim().toUpperCase() !== 'SVC' ? product.brand : 'Khushi Collections'}
          </p>
          <h1 className="mt-1 text-3xl font-semibold wrap-anywhere">{product.name}</h1>
          {product.rating.count > 0 && (
            <p className="mt-2 flex items-center gap-2">
              <Star aria-hidden className="size-5 fill-gold text-gold-deep" />
              {product.rating.average.toFixed(1)} out of 5 ({product.rating.count}{' '}
              {product.rating.count === 1 ? 'review' : 'reviews'})
            </p>
          )}
          {variant ? (
            <Purchase product={product} variant={variant} onSelect={select} />
          ) : (
            <p className="mt-6">This product is not available at the moment.</p>
          )}
        </div>
      </div>
      <Details product={product} />
      <ProductRow title="Bestsellers" flag="bestseller" excludeId={product.id} />
      <ProductRow title="Trending" flag="trending" excludeId={product.id} />
    </div>
  );
}

interface PurchaseProps {
  product: ProductDetail;
  variant: Variant;
  onSelect: (variant: Variant) => void;
}

function Purchase({ product, variant, onSelect }: PurchaseProps) {
  const [wanted, setWanted] = useState(1);
  const [addedOpen, setAddedOpen] = useState(false);
  const toast = useToast();
  const currency = usePublicConfig().data?.currency;
  const actions = useCartActions();
  const line = useCart().lines.find((l) => l.variantId === variant.id);
  const inBag = line?.quantity ?? 0;
  const { ids, toggle, busy: wishBusy } = useWishlist();
  const wished = ids.includes(product.id);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  // Until the customer chooses, as it is in the bag.
  const [choice, setChoice] = useState<readonly string[] | null>(null);
  const addOns = choice ?? line?.addOns ?? [];

  const remaining = Math.max(0, variant.stock - inBag);
  const quantity = Math.min(wanted, Math.max(1, remaining));
  const canAdd = remaining > 0;

  const purchase = (after: () => void) => {
    const done = (problem: string | null) => {
      setBusy(false);
      if (problem !== null) {
        toast(problem, 'error');
        return;
      }
      trackAddToCart({
        id: variant.sku || product.slug || product.id,
        name: product.name,
        pricePaise: variant.price,
        quantity,
        ...(currency ? { currency } : {}),
      });
      setWanted(1);
      setChoice(null);
      after();
    };
    setBusy(true);
    void actions.add({ id: variant.id, stock: variant.stock, price: variant.price, name: product.name }, quantity, addOns).then(done);
  };
  const add = () => purchase(() => setAddedOpen(true));
  const buyNow = () => purchase(() => navigate(paths.checkout));
  const addLabel = variant.stock === 0 ? 'Out of stock' : canAdd ? 'Add to Bag' : 'All stock is in your bag';

  return (
    <>
      <p className="mt-2 text-sm text-muted">SKU: {variant.sku}</p>
      <div className="mt-4">
        <Price price={variant.price} mrp={variant.mrp} currency={currency} showOffer />
      </div>
      <OptionGroup
        title="Colour"
        options={colourOptions(product.variants, variant)}
        onChoose={(key) => onSelect(chooseColour(product.variants, variant, key))}
      />
      <OptionGroup
        title="Size"
        options={sizeOptions(product.variants, variant)}
        onChoose={(key) => onSelect(chooseSize(product.variants, variant, key))}
      />
      <AddOnChoices addOns={product.addOns} chosen={addOns} currency={currency} onChange={setChoice} />
      <p role="status" className={cx('mt-6 font-semibold', variant.stock > 0 ? 'text-success' : 'text-danger')}>
        {variant.stock === 0 ? 'Out of stock' : variant.stock <= 5 ? `Only ${variant.stock} left` : 'In stock'}
        {inBag > 0 && <span className="text-muted"> ({inBag} in your bag)</span>}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Quantity" className="inline-flex items-center rounded-full border border-brown bg-white">
          <IconButton label="Decrease quantity" disabled={!canAdd || quantity <= 1} onClick={() => setWanted(quantity - 1)} className="disabled:opacity-40">
            <Minus aria-hidden className="size-4" />
          </IconButton>
          <output aria-live="polite" className="min-w-8 text-center">
            {quantity}
          </output>
          <IconButton label="Increase quantity" disabled={quantity >= remaining} onClick={() => setWanted(quantity + 1)} className="disabled:opacity-40">
            <Plus aria-hidden className="size-4" />
          </IconButton>
        </div>
        <Button disabled={!canAdd} loading={busy} onClick={buyNow} className="max-lg:hidden">
          Buy now
        </Button>
        <Button variant="secondary" disabled={!canAdd} loading={busy} onClick={add} className="max-lg:hidden">
          {addLabel}
        </Button>
        <Button variant="secondary" aria-pressed={wished} loading={wishBusy} onClick={() => void toggle(product.id)}>
          <Heart aria-hidden className={cx('size-5', wished && 'fill-current')} />
          {wished ? 'In your wishlist' : 'Add to wishlist'}
        </Button>
      </div>
      <PincodeEstimate />
      <div data-bottom-bar className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t border-line bg-white px-3 py-3 lg:hidden">
        <span className="shrink-0 text-sm">
          <Price price={variant.price} mrp={variant.mrp} currency={currency} />
        </span>
        <Button
          variant="secondary"
          aria-label="Add to bag"
          disabled={!canAdd}
          loading={busy}
          onClick={add}
          className="ml-auto shrink-0 px-4"
        >
          <ShoppingBag aria-hidden className="size-5" />
        </Button>
        <Button disabled={!canAdd} loading={busy} onClick={buyNow} className="shrink-0 px-5">
          Buy now
        </Button>
      </div>
      <Modal open={addedOpen} onClose={() => setAddedOpen(false)} title="Added to your bag">
        <div className="relative flex flex-col items-center pt-2 text-center">
          <div aria-hidden className="pointer-events-none relative mb-3 flex size-14 items-center justify-center">
            {[
              { bx: '-54px', by: '-36px', br: '-140deg', color: 'bg-gold' },
              { bx: '56px', by: '-34px', br: '150deg', color: 'bg-button' },
              { bx: '-68px', by: '4px', br: '-90deg', color: 'bg-emerald-600' },
              { bx: '68px', by: '6px', br: '110deg', color: 'bg-rose-600' },
              { bx: '-44px', by: '42px', br: '-170deg', color: 'bg-button' },
              { bx: '46px', by: '44px', br: '170deg', color: 'bg-gold' },
              { bx: '0px', by: '-56px', br: '90deg', color: 'bg-rose-500' },
              { bx: '-24px', by: '-48px', br: '-60deg', color: 'bg-emerald-500' },
              { bx: '26px', by: '-48px', br: '60deg', color: 'bg-gold' },
              { bx: '-28px', by: '46px', br: '-120deg', color: 'bg-rose-500' },
              { bx: '28px', by: '46px', br: '120deg', color: 'bg-emerald-600' },
            ].map((p, idx) => (
              <span
                key={idx}
                style={{ '--bx': p.bx, '--by': p.by, '--br': p.br } as CSSProperties}
                className={cx('blaster-particle absolute top-1/2 left-1/2 h-2 w-2 rounded-xs', p.color)}
              />
            ))}
            <span className="relative flex size-12 items-center justify-center rounded-full border-2 border-gold bg-button text-white shadow-md">
              <Check aria-hidden className="size-6 stroke-[2.5]" />
            </span>
          </div>
          <p className="text-xs font-semibold tracking-wider text-brown uppercase">Ready in your shopping bag</p>
        </div>
        <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-gold/45 bg-cream p-3">
          {(variant.image ?? product.images[0]?.url) && (
            <SafeImage
              src={variant.image ?? product.images[0]?.url}
              alt=""
              className="aspect-3/4 w-16 shrink-0 rounded-xl object-cover object-top shadow-xs"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-heading text-sm font-semibold text-dark wrap-anywhere">{product.name}</p>
            <p className="mt-0.5 text-xs text-muted">
              {[variant.colour?.name, variant.size].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-1">
              <Price price={variant.price} mrp={variant.mrp} currency={currency} />
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => setAddedOpen(false)} className="w-full justify-center">
            Continue Shopping
          </Button>
          <Link to={paths.cart} className={cx(buttonClass('gold'), 'w-full justify-center gap-1.5')}>
            <ShoppingBag aria-hidden className="size-4" />
            Go to Cart
          </Link>
        </div>
      </Modal>
    </>
  );
}

const trustAccordions = [
  {
    title: 'Shipping information',
    body: 'Orders are dispatched within 24–48 business hours with insured pan-India delivery in 3–7 business days. Free shipping on orders over ₹999.',
    href: paths.shipping,
    linkLabel: 'Read full shipping policy',
  },
  {
    title: 'Returns & exchange policy',
    body: 'Easy 7-day returns or exchanges for unworn, unwashed items with original tags intact.',
    href: paths.returns,
    linkLabel: 'Read full returns policy',
  },
  {
    title: 'Fabric care guide',
    body: 'Handwoven silks and zari weaves last generations with dry cleaning or gentle cold-water care away from direct sunlight.',
    href: paths.fabricCare,
    linkLabel: 'View complete fabric care guide',
  },
];

function PincodeEstimate() {
  const [pincode, setPincode] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const check = () => {
    const clean = pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setStatus({ ok: false, text: 'Enter a valid 6-digit Indian pincode.' });
      return;
    }
    const isSouth = /^[56]/.test(clean);
    setStatus({
      ok: true,
      text: isSouth
        ? `Estimated delivery in 3–5 business days to ${clean}.`
        : `Estimated delivery in 4–7 business days to ${clean}.`,
    });
  };

  return (
    <div className="mt-6 rounded-2xl border border-line bg-white p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-dark">
        <MapPin aria-hidden className="size-4 text-button" />
        Check delivery estimate
      </p>
      <div className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          aria-label="Delivery pincode"
          placeholder="Enter 6-digit pincode (e.g. 500001)"
          value={pincode}
          onChange={(e) => {
            setPincode(e.target.value.replace(/[^0-9]/g, ''));
            setStatus(null);
          }}
          className="min-h-10 flex-1 rounded-full border border-line bg-cream/60 px-4 text-sm text-dark placeholder:text-muted"
        />
        <Button type="button" variant="secondary" onClick={check} className="min-h-10 shrink-0 px-4 text-sm">
          Check
        </Button>
      </div>
      {status && (
        <p role="status" className={cx('mt-2 flex items-center gap-1.5 text-xs font-medium', status.ok ? 'text-success' : 'text-danger')}>
          {status.ok && <Truck aria-hidden className="size-3.5 shrink-0" />}
          <span>{status.text}</span>
        </p>
      )}
    </div>
  );
}

function Details({ product }: { product: ProductDetail }) {
  const isSaree =
    product.categories.some((c) => /saree|sari/i.test(c.name) || /saree|sari/i.test(c.slug)) ||
    /saree|sari/i.test(product.name);
  const rows = [
    ['Fabric', product.fabric],
    ...(isSaree
      ? [
          ['Zari type', product.zariType],
          ['Saree length', product.sareeLength],
          ['Blouse length', product.blouseLength],
          ['Blouse piece', product.hasBlousePiece ? 'Included' : 'Not included'],
        ]
      : []),
  ].filter(([, value]) => value);
  return (
    <div className="mt-12 grid gap-10 border-t border-line pt-10 lg:grid-cols-2">
      <div className="space-y-8">
        {product.description && (
          <section>
            <h2 className="text-xl font-semibold">Description</h2>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-dark/90 wrap-anywhere">{product.description}</p>
          </section>
        )}
        {rows.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold">Technical details</h2>
            <dl className="mt-3 divide-y divide-line border-y border-line">
              {rows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-2 gap-4 py-2.5">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-medium wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      <section>
        <h2 className="text-xl font-semibold">Shipping, Returns &amp; Care</h2>
        <div className="mt-3 border-t border-line">
          {trustAccordions.map((item) => (
            <Accordion key={item.href} title={item.title}>
              <p className="text-sm leading-relaxed">{item.body}</p>
              <Link to={item.href} className="mt-2 inline-block text-sm font-semibold text-button underline">
                {item.linkLabel}
              </Link>
            </Accordion>
          ))}
        </div>
      </section>
    </div>
  );
}
