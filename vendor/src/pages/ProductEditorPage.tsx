import { ApiError, errorText } from '@shared/api/client';
import { ColourSelect } from '@shared/catalogue/ColourSelect';
import {
  buildOptionList,
  DEFAULT_COLOURS,
  DEFAULT_SIZES,
  hexForColour,
} from '@shared/catalogue/variant-options';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Checkbox, Input, Select, Textarea } from '@shared/ui/Field';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  createVendorCategory,
  createVendorProduct,
  fetchVendorAttributes,
  fetchVendorCategories,
  fetchVendorProduct,
  paiseToRupeesInput,
  type ProductDetail,
  PRODUCT_STATUSES,
  type ProductStatus,
  rupeesToPaise,
  type VendorCategory,
  updateVendorProduct,
  uploadVendorMedia,
} from '../api/catalogue';
import { useVendorBase } from '../session';

interface ImageFormItem {
  url: string;
  alt: string;
  publicId?: string;
}

interface VariantFormItem {
  key: string;
  id?: string;
  colourName: string;
  colourHex: string;
  size: string;
  mrp: string;
  price: string;
  loadedStock: number;
  stockDelta: string;
  initialStock: string;
}

interface ProductFormState {
  name: string;
  description: string;
  category: string;
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  mrp: string;
  price: string;
  taxRate: string;
  status: ProductStatus;
  flags: string[];
  tags: string[];
  images: ImageFormItem[];
  variants: VariantFormItem[];
}

const FLAG_OPTIONS = [
  { value: 'festive', label: 'Festive' },
  { value: 'trending', label: 'Trending' },
  { value: 'bestseller', label: 'Bestseller' },
  { value: 'new-arrival', label: 'New Arrival' },
  { value: 'weekend-sale', label: 'Weekend Sale' },
  { value: 'regular', label: 'Regular' },
] as const;

function emptyVariant(key: string): VariantFormItem {
  return { key, colourName: '', colourHex: '#8C6246', size: '', mrp: '', price: '', loadedStock: 0, stockDelta: '0', initialStock: '5' };
}

function emptyProductForm(): ProductFormState {
  return {
    name: '',
    description: '',
    category: '',
    fabric: '',
    zariType: '',
    sareeLength: '',
    blouseLength: '',
    hasBlousePiece: false,
    mrp: '',
    price: '',
    taxRate: '5',
    status: 'active',
    flags: [],
    tags: [],
    images: [],
    variants: [emptyVariant('new-0')],
  };
}

function formFromProduct(p: ProductDetail): ProductFormState {
  return {
    name: p.name,
    description: p.description,
    category: p.category ?? '',
    fabric: p.fabric,
    zariType: p.zariType,
    sareeLength: p.sareeLength,
    blouseLength: p.blouseLength,
    hasBlousePiece: p.hasBlousePiece,
    mrp: paiseToRupeesInput(p.mrp),
    price: paiseToRupeesInput(p.price),
    taxRate: String(p.taxRate ?? 0),
    status: p.status,
    flags: p.flags ?? [],
    tags: p.tags ?? [],
    images: p.images.map((img) => ({ url: img.url, alt: img.alt, ...(img.publicId ? { publicId: img.publicId } : {}) })),
    variants: p.variants.map((v) => ({
      key: v.id,
      id: v.id,
      colourName: v.colour?.name ?? '',
      colourHex: v.colour?.hex || '#8C6246',
      size: v.size,
      mrp: paiseToRupeesInput(v.mrp),
      price: paiseToRupeesInput(v.price),
      loadedStock: v.stock,
      stockDelta: '0',
      initialStock: '0',
    })),
  };
}

function skuSegment(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

/** A unique product SKU built from the name — staff never type one. */
function autoSku(name: string): string {
  const base = skuSegment(name).slice(0, 20) || 'PROD';
  return `${base}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

const FABRIC_OPTIONS = [
  // Cotton
  'Pure Cotton', 'Cambric Cotton', 'Mul Cotton', 'Slub Cotton', 'Rayon Cotton', 'Kota Cotton',
  // Fancy & western dress fabrics
  'Georgette', 'Chiffon', 'Crepe', 'Organza',
  // Premium dress fabrics
  'Roman Silk', 'Mul Chanderi', 'Vertical Fabric', 'Vichitra Silk',
  // Silks & other weaves
  'Art Silk', 'Banarasi Silk', 'Cotton', 'Cotton Silk', 'Crepe Silk', 'Dola Silk', 'Gadwal',
  'Jamdani', 'Kanjivaram Silk', 'Linen', 'Mysore Silk', 'Pure Silk', 'Semi Pattu', 'Tissue Silk',
  'Tussar Silk', 'Viscose Georgette',
] as const;
const ZARI_OPTIONS = ['No zari', 'Gold zari', 'Silver zari', 'Copper zari', 'Half-fine zari', 'Pure zari', 'Tissue zari'] as const;
const SAREE_LENGTH_OPTIONS = ['5.5 Meters', '6.2 Meters (with blouse)', '6.5 Meters', '9 Meters'] as const;
const BLOUSE_LENGTH_OPTIONS = ['No blouse', '0.8 Meter', '1 Meter'] as const;

function pickOptions(values: readonly string[], current: string, placeholder: string) {
  const list = current.trim() && !values.includes(current) ? [current, ...values] : values;
  return [{ value: '', label: placeholder }, ...list.map((v) => ({ value: v, label: v }))];
}

export function ProductEditorPage() {
  const { id } = useParams();
  const base = useVendorBase();
  const isNew = !id;

  const productQuery = useQuery({
    queryKey: ['vendor-product', id],
    enabled: !isNew,
    queryFn: ({ signal }) => fetchVendorProduct(id!, signal),
  });

  const categoriesQuery = useQuery({
    queryKey: ['vendor-categories'],
    queryFn: ({ signal }) => fetchVendorCategories(signal),
  });

  const attributesQuery = useQuery({
    queryKey: ['vendor-attributes'],
    queryFn: ({ signal }) => fetchVendorAttributes(signal),
  });

  if (!isNew && productQuery.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading product" className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!isNew && productQuery.isError) {
    if (productQuery.error instanceof ApiError && productQuery.error.status === 404) {
      return (
        <EmptyState
          title="Product not found"
          message="This product does not exist in your store."
          action={
            <Link to={`${base}/products`} className={buttonClass('primary')}>
              Back to products
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        title="Could not load product"
        message={errorText(productQuery.error)}
        actionLabel="Try again"
        onAction={() => void productQuery.refetch()}
      />
    );
  }

  return (
    <ProductEditorForm
      key={isNew ? 'new' : productQuery.data!.id}
      isNew={isNew}
      initialProduct={isNew ? null : productQuery.data!}
      categories={categoriesQuery.data ?? []}
      attributes={attributesQuery.data ?? []}
    />
  );
}

interface EditorFormProps {
  isNew: boolean;
  initialProduct: ProductDetail | null;
  categories: Awaited<ReturnType<typeof fetchVendorCategories>>;
  attributes: Awaited<ReturnType<typeof fetchVendorAttributes>>;
}

function ProductEditorForm({ isNew, initialProduct, categories, attributes }: EditorFormProps) {
  const navigate = useNavigate();
  const base = useVendorBase();
  const toast = useToast();
  const client = useQueryClient();
  const galleryInputId = useId();

  const initialForm = useMemo(
    () => (initialProduct ? formFromProduct(initialProduct) : emptyProductForm()),
    [initialProduct],
  );
  const [form, setForm] = useState<ProductFormState>(initialForm);
  const [revision, setRevision] = useState<number>(initialProduct?.revision ?? 0);
  const [conflictMessage, setConflictMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryError, setGalleryError] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  const colourAttrValues = useMemo(
    () => attributes.filter((a) => /colou?r/i.test(a.name)).flatMap((a) => a.values),
    [attributes],
  );
  const sizeAttrValues = useMemo(
    () => attributes.filter((a) => /size/i.test(a.name)).flatMap((a) => a.values),
    [attributes],
  );

  const listingPrice = useMemo(() => {
    const priced = form.variants.flatMap((v) => {
      const price = rupeesToPaise(v.price.trim() || form.price);
      const mrp = rupeesToPaise(v.mrp.trim() || form.mrp);
      return price === null || mrp === null ? [] : [{ price, mrp }];
    });
    return priced.length === 0 ? null : priced.reduce((best, v) => (v.price < best.price ? v : best));
  }, [form.variants, form.price, form.mrp]);

  const categoryOptions = useMemo(() => {
    const labelOf = (c: (typeof categories)[number]) =>
      `${c.level === 'sub' ? '— ' : c.level === 'child' ? '—— ' : ''}${c.name}`;
    // Show the "Dresses" main category (and its sub-items, which follow it in
    // tree order) first, keeping every other category in its existing order.
    const ordered = [...categories];
    const start = ordered.findIndex((c) => c.level === 'main' && /^dresses$/i.test(c.name));
    if (start > 0) {
      let end = start + 1;
      while (end < ordered.length && ordered[end]!.level !== 'main') end += 1;
      ordered.unshift(...ordered.splice(start, end - start));
    }
    return [{ value: '', label: 'Uncategorised' }, ...ordered.map((c) => ({ value: c.id, label: labelOf(c) }))];
  }, [categories]);

  const mainCategories = useMemo(
    () => categories.filter((c) => c.level === 'main'),
    [categories],
  );
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCatLevel, setNewCatLevel] = useState<'main' | 'sub'>('main');
  const [newCatParent, setNewCatParent] = useState('');
  const [newCatName, setNewCatName] = useState('');

  const createCategoryMutation = useMutation({
    mutationFn: () => {
      const trimmed = newCatName.trim();
      if (!trimmed) throw new Error('Enter a category name.');
      if (newCatLevel === 'sub' && !newCatParent) throw new Error('Select a parent main category.');
      return createVendorCategory({
        name: trimmed,
        level: newCatLevel,
        parent: newCatLevel === 'sub' ? newCatParent : null,
      });
    },
    onSuccess: (created) => {
      client.setQueryData<VendorCategory[]>(['vendor-categories'], (old) =>
        old ? [...old, created] : [created],
      );
      void client.invalidateQueries({ queryKey: ['vendor-categories'] });
      setForm((f) => ({ ...f, category: created.id }));
      setNewCatName('');
      setNewCatParent('');
      setShowNewCategory(false);
      toast(`${created.level === 'sub' ? 'Subcategory' : 'Category'} "${created.name}" added and selected.`, 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const mrpPaise = rupeesToPaise(form.mrp);
      const pricePaise = rupeesToPaise(form.price);
      if (!form.name.trim()) throw new Error('Product name is required.');
      const productSku = !isNew && initialProduct?.sku ? initialProduct.sku : autoSku(form.name);
      if (mrpPaise === null || pricePaise === null) throw new Error('Enter valid MRP and selling price amounts in rupees.');
      if (pricePaise > mrpPaise) throw new Error('Selling price cannot exceed MRP.');
      if (form.variants.length === 0) throw new Error('At least one variant is required.');

      const existingVariantById = new Map((initialProduct?.variants ?? []).map((ev) => [ev.id, ev]));
      const mappedVariants = form.variants.map((v, vIndex) => {
        const existingVariant = v.id ? existingVariantById.get(v.id) : undefined;
        const variantSku =
          existingVariant?.sku ||
          [skuSegment(productSku), skuSegment(v.colourName), skuSegment(v.size), String(vIndex + 1)]
            .filter(Boolean)
            .join('-')
            .slice(0, 64);
        const vMrp = v.mrp.trim() ? rupeesToPaise(v.mrp) : mrpPaise;
        const vPrice = v.price.trim() ? rupeesToPaise(v.price) : pricePaise;
        if (vMrp === null || vPrice === null) throw new Error(`Enter valid prices for variant ${vIndex + 1}.`);
        if (vPrice > vMrp) throw new Error(`Selling price cannot exceed MRP on variant ${vIndex + 1}.`);

        const colour = v.colourName.trim() ? { name: v.colourName.trim(), hex: v.colourHex || '#8C6246' } : undefined;
        const base = {
          ...(colour ? { colour } : {}),
          size: v.size.trim(),
          sku: variantSku,
          mrp: vMrp,
          price: vPrice,
          ...(existingVariant?.image ? { image: existingVariant.image } : {}),
          ...(existingVariant?.imagePublicId ? { imagePublicId: existingVariant.imagePublicId } : {}),
        };

        if (isNew) {
          const stock = Number.parseInt(v.initialStock, 10);
          if (!Number.isInteger(stock) || stock < 0) throw new Error(`Stock on variant ${vIndex + 1} must be 0 or more.`);
          return { ...base, stock };
        }
        if (v.id) {
          const stockDelta = Number.parseInt(v.stockDelta || '0', 10);
          if (!Number.isInteger(stockDelta)) throw new Error(`Stock change on variant ${vIndex + 1} must be a whole number.`);
          return { id: v.id, ...base, stockDelta };
        }
        const initialStock = Number.parseInt(v.initialStock || '0', 10);
        if (!Number.isInteger(initialStock) || initialStock < 0) throw new Error(`Stock on variant ${vIndex + 1} must be 0 or more.`);
        return { ...base, initialStock };
      });

      const listing = mappedVariants.reduce((best, v) => (v.price < best.price ? v : best));

      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        sku: productSku,
        ...(!isNew && initialProduct?.brand ? { brand: initialProduct.brand } : {}),
        ...(!isNew && initialProduct?.videoUrl ? { videoUrl: initialProduct.videoUrl } : {}),
        description: form.description,
        category: form.category || null,
        fabric: form.fabric.trim(),
        zariType: form.zariType.trim(),
        sareeLength: form.sareeLength.trim(),
        blouseLength: form.blouseLength.trim(),
        hasBlousePiece: form.hasBlousePiece,
        images: form.images.map((img) => ({ url: img.url, alt: img.alt.trim(), ...(img.publicId ? { publicId: img.publicId } : {}) })),
        mrp: listing.mrp,
        price: listing.price,
        taxRate: Number(form.taxRate) || 0,
        // SEO is taken from the product name and description automatically.
        seo: {
          title: form.name.replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[\uD800-\uDBFF]$/, '').trim(),
          description: form.description.replace(/\s+/g, ' ').trim().slice(0, 320).replace(/[\uD800-\uDBFF]$/, '').trim(),
        },
        status: form.status,
        flags: form.flags,
        tags: form.tags,
        variants: mappedVariants,
        ...(!isNew ? { revision } : {}),
      };

      return isNew ? createVendorProduct(payload) : updateVendorProduct(initialProduct!.id, payload);
    },
    onSuccess: (saved) => {
      setConflictMessage('');
      setSaveError('');
      void client.invalidateQueries({ queryKey: ['vendor-products'] });
      void client.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      void client.setQueryData(['vendor-product', saved.id], saved);
      const nextForm = formFromProduct(saved);
      setForm(nextForm);
      setRevision(saved.revision);
      toast(isNew ? 'Product created.' : 'Product saved.', 'success');
      void navigate(`${base}/products`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409 && err.code === 'CONFLICT') {
        setConflictMessage(err.message);
        setSaveError('');
        return;
      }
      setSaveError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : errorText(err));
    },
  });

  const handleGalleryUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingGallery(true);
    setGalleryError('');
    try {
      const uploadedItems: ImageFormItem[] = [];
      for (const file of Array.from(files)) {
        const res = await uploadVendorMedia(file);
        uploadedItems.push({ url: res.url, alt: form.name.trim(), publicId: res.publicId });
      }
      setForm((prev) => ({ ...prev, images: [...prev.images, ...uploadedItems] }));
    } catch (err) {
      setGalleryError(errorText(err));
    } finally {
      setUploadingGallery(false);
    }
  };

  const moveImage = (index: number, toIndex: number) => {
    setForm((prev) => {
      if (toIndex < 0 || toIndex >= prev.images.length) return prev;
      const next = [...prev.images];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(toIndex, 0, moved);
      return { ...prev, images: next };
    });
  };

  const updateVariant = (idx: number, patch: Partial<VariantFormItem>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((item, i) => (i === idx ? { ...item, ...patch } : item)) }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link to={`${base}/products`} className="text-sm font-semibold text-button hover:underline">
          ← Back to products
        </Link>
        <h1 className="font-heading text-2xl font-semibold">{isNew ? 'New product' : form.name || 'Edit product'}</h1>
      </div>

      {conflictMessage && (
        <div role="alert" className="rounded-2xl border border-danger bg-white p-4">
          <p className="text-sm font-semibold text-danger">{conflictMessage}</p>
          <p className="mt-1 text-sm text-muted">Reload the product and try again.</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Basic information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Product name"
              required
              maxLength={160}
              placeholder="e.g. Red Kanjivaram Silk Saree"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ProductStatus }))}
              options={PRODUCT_STATUSES}
            />
            <div className="space-y-2">
              <Select
                label="Category"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                options={categoryOptions}
              />
              {!showNewCategory ? (
                <button
                  type="button"
                  onClick={() => setShowNewCategory(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-button hover:underline"
                >
                  <Plus aria-hidden className="size-3.5" />
                  Add new category / subcategory
                </button>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-admin-line bg-cream/50 p-3">
                  <p className="text-xs font-semibold text-dark">New category / subcategory</p>
                  <Select
                    label="Type"
                    value={newCatLevel}
                    onChange={(e) => {
                      const level = e.target.value as 'main' | 'sub';
                      setNewCatLevel(level);
                      if (level === 'main') setNewCatParent('');
                    }}
                    options={[
                      { value: 'main', label: 'Main category' },
                      { value: 'sub', label: 'Subcategory' },
                    ]}
                  />
                  {newCatLevel === 'sub' && (
                    <Select
                      label="Parent main category"
                      value={newCatParent}
                      onChange={(e) => setNewCatParent(e.target.value)}
                      options={[
                        { value: '', label: mainCategories.length ? 'Select main category…' : 'Create a main category first' },
                        ...mainCategories.map((c) => ({ value: c.id, label: c.name })),
                      ]}
                    />
                  )}
                  <Input
                    label={newCatLevel === 'sub' ? 'Subcategory name' : 'Category name'}
                    placeholder={newCatLevel === 'sub' ? 'e.g. Organza Sarees' : 'e.g. Bridal Collection'}
                    maxLength={80}
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={createCategoryMutation.isPending}
                      onClick={() => {
                        setShowNewCategory(false);
                        setNewCatName('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      loading={createCategoryMutation.isPending}
                      onClick={() => createCategoryMutation.mutate()}
                    >
                      Add &amp; select
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <Textarea
            label="Description"
            rows={4}
            maxLength={10_000}
            placeholder="Describe the saree: fabric, colour, border, occasion, blouse details…"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Pricing & saree details</h2>
          <p className="text-sm text-muted">
            The price shown in the shop is the lowest variant price
            {listingPrice ? (
              <>
                : <strong>{formatMoney(listingPrice.price)}</strong> (MRP {formatMoney(listingPrice.mrp)}).
              </>
            ) : (
              '.'
            )}{' '}
            These two fields fill in any variant left blank.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input label="MRP (₹)" required type="number" min="1" step="0.01" placeholder="e.g. 1999" value={form.mrp} onChange={(e) => setForm((f) => ({ ...f, mrp: e.target.value }))} />
            <Input label="Selling price (₹)" required type="number" min="1" step="0.01" placeholder="e.g. 1499" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
            <div>
              <Input label="Fabric" list="fabric-options" maxLength={80} placeholder="Pick or type a fabric…" value={form.fabric} onChange={(e) => setForm((f) => ({ ...f, fabric: e.target.value }))} />
              <datalist id="fabric-options">{FABRIC_OPTIONS.map((v) => <option key={v} value={v} />)}</datalist>
            </div>
            <Select label="Zari type" value={form.zariType} onChange={(e) => setForm((f) => ({ ...f, zariType: e.target.value }))} options={pickOptions(ZARI_OPTIONS, form.zariType, 'Select zari type…')} />
            <Select label="Saree length" value={form.sareeLength} onChange={(e) => setForm((f) => ({ ...f, sareeLength: e.target.value }))} options={pickOptions(SAREE_LENGTH_OPTIONS, form.sareeLength, 'Select length…')} />
            <Select label="Blouse length" value={form.blouseLength} onChange={(e) => setForm((f) => ({ ...f, blouseLength: e.target.value }))} options={pickOptions(BLOUSE_LENGTH_OPTIONS, form.blouseLength, 'Select blouse length…')} />
          </div>
          <Checkbox label="Includes unstitched blouse piece" checked={form.hasBlousePiece} onChange={(e) => setForm((f) => ({ ...f, hasBlousePiece: e.target.checked }))} />
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold">Photos</h2>
              <p className="text-xs text-muted">The first photo is the main one shown to shoppers.</p>
            </div>
            <div>
              <label htmlFor={galleryInputId} className="sr-only">
                Upload product photos
              </label>
              <input
                id={galleryInputId}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploadingGallery}
                onChange={(e) => {
                  const files = e.target.files;
                  void handleGalleryUpload(files).finally(() => {
                    e.target.value = '';
                  });
                }}
                className="block max-w-full text-sm file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-full file:border file:border-brown file:bg-white file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-button hover:file:bg-cream"
              />
            </div>
          </div>
          {uploadingGallery && <p className="text-sm text-muted">Uploading photos…</p>}
          {galleryError && (
            <p role="alert" className="text-sm text-danger">
              {galleryError}
            </p>
          )}
          {form.images.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {form.images.map((img, idx) => (
                <div key={`${img.url}-${idx}`} className="space-y-3 rounded-xl border border-admin-line p-3">
                  <div className="flex items-start gap-3">
                    <SafeImage src={img.url} alt={img.alt || form.name} className="size-20 shrink-0 rounded-lg border border-admin-line object-cover" />
                    <div className="min-w-0 flex-1 space-y-2">
                      {idx === 0 && <Badge tone="gold">Main</Badge>}
                      <Input label={`Photo ${idx + 1} description`} value={img.alt} onChange={(e) => setForm((f) => ({ ...f, images: f.images.map((item, i) => (i === idx ? { ...item, alt: e.target.value } : item)) }))} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {idx > 0 && (
                      <button type="button" onClick={() => moveImage(idx, 0)} className="rounded-full border border-brown px-2.5 py-1 text-xs font-semibold text-button hover:bg-cream">
                        Make main
                      </button>
                    )}
                    <button type="button" aria-label={`Move photo ${idx + 1} earlier`} disabled={idx === 0} onClick={() => moveImage(idx, idx - 1)} className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40">
                      <ArrowUp aria-hidden className="size-3.5" />
                    </button>
                    <button type="button" aria-label={`Move photo ${idx + 1} later`} disabled={idx === form.images.length - 1} onClick={() => moveImage(idx, idx + 1)} className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40">
                      <ArrowDown aria-hidden className="size-3.5" />
                    </button>
                    <button type="button" aria-label={`Remove photo ${idx + 1}`} onClick={() => setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== idx) }))} className="rounded-full border border-danger p-1.5 text-danger hover:bg-cream">
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <div>
            <h2 className="font-heading text-lg font-semibold">Variations & stock</h2>
            <p className="text-xs text-muted">Add a row for each colour or size. Leave colour and size blank if there is only one.</p>
          </div>

          <div className="space-y-4">
            {form.variants.map((v, idx) => {
              const deltaNum = Number.parseInt(v.stockDelta || '0', 10) || 0;
              const previewStock = v.loadedStock + deltaNum;
              return (
                <div key={v.key} className="space-y-3 rounded-xl border border-admin-line p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">Variation {idx + 1}{v.id ? '' : ' (New)'}</span>
                    <button
                      type="button"
                      aria-label={`Remove variation ${idx + 1}`}
                      disabled={form.variants.length <= 1}
                      onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }))}
                      className="rounded-full border border-danger p-1.5 text-danger hover:bg-cream disabled:opacity-40"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <ColourSelect
                      label="Colour"
                      value={v.colourName}
                      options={buildOptionList(DEFAULT_COLOURS, colourAttrValues, v.colourName, 'Select colour')}
                      onChange={(colourName) => {
                        updateVariant(idx, {
                          colourName,
                          colourHex: colourName ? hexForColour(colourName, v.colourHex) : v.colourHex,
                        });
                      }}
                    />
                    <Select
                      label="Size"
                      value={v.size}
                      options={buildOptionList(DEFAULT_SIZES, sizeAttrValues, v.size, 'Select size')}
                      onChange={(e) => updateVariant(idx, { size: e.target.value })}
                    />
                    <Input label="MRP (₹)" type="number" min="1" step="0.01" placeholder="Blank = same as above" value={v.mrp} onChange={(e) => updateVariant(idx, { mrp: e.target.value })} />
                    <Input label="Selling price (₹)" type="number" min="1" step="0.01" placeholder="Blank = same as above" value={v.price} onChange={(e) => updateVariant(idx, { price: e.target.value })} />
                    {v.id ? (
                      <Input
                        label="Stock change (+/-)"
                        type="number"
                        value={v.stockDelta}
                        hint={`In stock: ${v.loadedStock}${deltaNum !== 0 ? ` → ${previewStock}` : ''}`}
                        onChange={(e) => updateVariant(idx, { stockDelta: e.target.value })}
                      />
                    ) : (
                      <Input label="Stock" type="number" min="0" value={v.initialStock} onChange={(e) => updateVariant(idx, { initialStock: e.target.value })} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, emptyVariant(`new-${Date.now()}-${f.variants.length}`)] }))}
            >
              <Plus aria-hidden className="size-4" />
              Add variation
            </Button>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="font-heading text-lg font-semibold">Flags &amp; tags</h2>
          <div className="flex flex-wrap gap-4">
            {FLAG_OPTIONS.map((opt) => (
              <Checkbox
                key={opt.value}
                label={opt.label}
                checked={form.flags.includes(opt.value)}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    flags: e.target.checked
                      ? [...f.flags, opt.value]
                      : f.flags.filter((x) => x !== opt.value),
                  }))
                }
              />
            ))}
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 sm:max-w-xs">
                <Input
                  label="Tags"
                  placeholder="Add a tag"
                  maxLength={40}
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const t = tagDraft.trim();
                      if (t && !form.tags.includes(t)) {
                        setForm((f) => ({ ...f, tags: [...f.tags, t] }));
                      }
                      setTagDraft('');
                    }
                  }}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const t = tagDraft.trim();
                  if (t && !form.tags.includes(t)) {
                    setForm((f) => ({ ...f, tags: [...f.tags, t] }));
                  }
                  setTagDraft('');
                }}
              >
                Add tag
              </Button>
            </div>
            {form.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-admin-line bg-cream px-3 py-1 text-xs font-medium text-dark"
                  >
                    {tag}
                    <button
                      type="button"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => setForm((f) => ({ ...f, tags: f.tags.filter((x) => x !== tag) }))}
                      className="text-muted hover:text-danger"
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {saveError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link to={`${base}/products`} className={buttonClass('secondary')}>
            Cancel
          </Link>
          <Button type="submit" loading={saveMutation.isPending}>
            {isNew ? 'Create product' : 'Save changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}
