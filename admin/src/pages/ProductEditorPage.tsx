import { ApiError, errorText } from '@shared/api/client';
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
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  type AdminProductDetail,
  adjustAdminVariantStock,
  archiveAdminProduct,
  createAdminProduct,
  duplicateAdminProduct,
  fetchAdminAttributes,
  fetchAdminCategories,
  fetchAdminProduct,
  paiseToRupeesInput,
  PRODUCT_ADD_ONS,
  PRODUCT_FLAGS,
  type ProductAddOn,
  PRODUCT_STATUSES,
  type ProductFlag,
  type ProductStatus,
  rupeesToPaise,
  updateAdminProduct,
  uploadAdminMedia,
} from '../api/catalogue';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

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
  sku: string;
  mrp: string;
  price: string;
  loadedStock: number;
  stockDelta: string;
  initialStock: string;
  image: string;
  imagePublicId: string;
}

interface ProductFormState {
  name: string;
  slug: string;
  sku: string;
  brand: string;
  description: string;
  category: string;
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  mrp: string;
  price: string;
  status: ProductStatus;
  flags: ProductFlag[];
  addOns: ProductAddOn[];
  tags: string[];
  images: ImageFormItem[];
  videoUrl: string;
  seoTitle: string;
  seoDescription: string;
  variants: VariantFormItem[];
}

function emptyVariant(key: string): VariantFormItem {
  return {
    key,
    colourName: '',
    colourHex: '#8C6246',
    size: '',
    sku: '',
    mrp: '',
    price: '',
    loadedStock: 0,
    stockDelta: '0',
    initialStock: '0',
    image: '',
    imagePublicId: '',
  };
}

function emptyProductForm(): ProductFormState {
  return {
    name: '',
    slug: '',
    sku: '',
    brand: '',
    description: '',
    category: '',
    fabric: '',
    zariType: '',
    sareeLength: '',
    blouseLength: '',
    hasBlousePiece: false,
    mrp: '',
    price: '',
    status: 'active',
    flags: [],
    addOns: [],
    tags: [],
    images: [],
    videoUrl: '',
    seoTitle: '',
    seoDescription: '',
    variants: [emptyVariant('new-0')],
  };
}

function formFromProduct(p: AdminProductDetail): ProductFormState {
  return {
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    brand: p.brand,
    description: p.description,
    category: p.category ?? '',
    fabric: p.fabric,
    zariType: p.zariType,
    sareeLength: p.sareeLength,
    blouseLength: p.blouseLength,
    hasBlousePiece: p.hasBlousePiece,
    mrp: paiseToRupeesInput(p.mrp),
    price: paiseToRupeesInput(p.price),
    status: p.status,
    flags: [...p.flags],
    addOns: [...p.addOns],
    tags: [...p.tags],
    images: p.images.map((img) => ({
      url: img.url,
      alt: img.alt,
      ...(img.publicId ? { publicId: img.publicId } : {}),
    })),
    videoUrl: p.videoUrl ?? '',
    seoTitle: p.seo.title,
    seoDescription: p.seo.description,
    variants: p.variants.map((v) => ({
      key: v.id,
      id: v.id,
      colourName: v.colour?.name ?? '',
      colourHex: v.colour?.hex || '#8C6246',
      size: v.size,
      sku: v.sku,
      mrp: paiseToRupeesInput(v.mrp),
      price: paiseToRupeesInput(v.price),
      loadedStock: v.stock,
      stockDelta: '0',
      initialStock: '0',
      image: v.image ?? '',
      imagePublicId: v.imagePublicId ?? '',
    })),
  };
}

function skuSegment(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A unique product SKU built from the name, used when staff leave the SKU blank. */
function autoSku(name: string): string {
  const base = skuSegment(name).slice(0, 20) || 'PROD';
  return `${base}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

// Curated dropdowns so staff choose a value instead of typing it (prevents spelling mistakes).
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

/** Select options from a curated list, keeping the saved value even if it is not on the list. */
function pickOptions(values: readonly string[], current: string, placeholder: string) {
  const list = current.trim() && !values.includes(current) ? [current, ...values] : values;
  return [{ value: '', label: placeholder }, ...list.map((v) => ({ value: v, label: v }))];
}

export function ProductEditorPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isNew = !id;
  // When creating a product for a specific store, its id is passed as ?store=<id>.
  const storeId = isNew ? searchParams.get('store') : null;

  const productQuery = useQuery({
    queryKey: ['admin-product', id],
    enabled: !isNew,
    queryFn: ({ signal }) => fetchAdminProduct(id!, signal),
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', 'all'],
    queryFn: ({ signal }) => fetchAdminCategories({}, signal),
  });

  const attributesQuery = useQuery({
    queryKey: ['admin-attributes', 'all'],
    queryFn: ({ signal }) => fetchAdminAttributes(undefined, signal),
  });
  // Bumped only by "Reload latest": background refetches must never rebuild a form in use.
  const [generation, setGeneration] = useState(0);

  if (!isNew && productQuery.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading product" className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!isNew && productQuery.isError) {
    if (productQuery.error instanceof ApiError && productQuery.error.status === 404) {
      return (
        <EmptyState
          title="Product not found"
          message="This product does not exist or may have been deleted."
          action={
            <Link to="/products" className={buttonClass('primary')}>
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
      key={isNew ? 'new' : `${productQuery.data!.id}-${generation}`}
      isNew={isNew}
      storeId={storeId}
      initialProduct={isNew ? null : productQuery.data!}
      categories={categoriesQuery.data ?? []}
      attributes={attributesQuery.data ?? []}
      onReload={() => void productQuery.refetch().then(() => setGeneration((g) => g + 1))}
    />
  );
}

interface EditorFormProps {
  isNew: boolean;
  storeId: string | null;
  initialProduct: AdminProductDetail | null;
  categories: Awaited<ReturnType<typeof fetchAdminCategories>>;
  attributes: Awaited<ReturnType<typeof fetchAdminAttributes>>;
  onReload: () => void;
}

function ProductEditorForm({ isNew, storeId, initialProduct, categories, attributes, onReload }: EditorFormProps) {
  const navigate = useNavigate();
  // Where "Back" and "Cancel" return to: the store's page when creating for a store, else the product list.
  const backTo = storeId ? `/stores/${storeId}` : '/products';
  const toast = useToast();
  const client = useQueryClient();
  const galleryInputId = useId();

  const initialForm = useMemo(
    () => (initialProduct ? formFromProduct(initialProduct) : emptyProductForm()),
    [initialProduct],
  );
  const [form, setForm] = useState<ProductFormState>(initialForm);
  const [baseline, setBaseline] = useState<string>(() => JSON.stringify(initialForm));
  const [revision, setRevision] = useState<number>(initialProduct?.revision ?? 0);
  const [conflictMessage, setConflictMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryError, setGalleryError] = useState('');

  // Bulk variant generator state
  const [bulkColours, setBulkColours] = useState<{ name: string; hex: string }[]>([]);
  const [bulkColourName, setBulkColourName] = useState('');
  const [bulkColourHex, setBulkColourHex] = useState('#8C6246');
  const [bulkSizesText, setBulkSizesText] = useState('');
  const [bulkInitialStock, setBulkInitialStock] = useState('5');
  const [bulkError, setBulkError] = useState('');

  const dirty = useMemo(() => JSON.stringify(form) !== baseline, [form, baseline]);
  const { blocker, markClean } = useUnsavedGuard(dirty);
  // Someone else saved this product after it was loaded here. Never replace the form: keep the edits.
  const changedElsewhere = !isNew && initialProduct !== null && initialProduct.revision !== revision;

  const listingPrice = useMemo(() => {
    const priced = form.variants.flatMap((v) => {
      const price = rupeesToPaise(v.price.trim() || form.price);
      const mrp = rupeesToPaise(v.mrp.trim() || form.mrp);
      return price === null || mrp === null ? [] : [{ price, mrp }];
    });
    return priced.length === 0 ? null : priced.reduce((best, v) => (v.price < best.price ? v : best));
  }, [form.variants, form.price, form.mrp]);

  const colourAttrValues = useMemo(
    () =>
      attributes
        .filter((a) => /colou?r/i.test(a.name))
        .flatMap((a) => a.values),
    [attributes],
  );
  const sizeAttrValues = useMemo(
    () =>
      attributes
        .filter((a) => /size/i.test(a.name))
        .flatMap((a) => a.values),
    [attributes],
  );

  const categoryOptions = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const labelOf = (c: (typeof categories)[number]) => {
      const parts = [c.name];
      let parentId = c.parent;
      while (parentId && byId.has(parentId)) {
        const parent = byId.get(parentId)!;
        parts.unshift(parent.name);
        parentId = parent.parent;
      }
      return parts.join(' > ');
    };
    const dressesFirst = (a: { label: string }, b: { label: string }) => {
      const rank = (l: string) => (/^dresses\b/i.test(l) ? 0 : 1);
      return rank(a.label) - rank(b.label) || a.label.localeCompare(b.label);
    };
    return [
      { value: '', label: 'Uncategorised' },
      ...categories.map((c) => ({ value: c.id, label: labelOf(c) })).sort(dressesFirst),
    ];
  }, [categories]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const mrpPaise = rupeesToPaise(form.mrp);
      const pricePaise = rupeesToPaise(form.price);
      if (!form.name.trim()) throw new Error('Product name is required.');
      // SKU is auto-generated from the name when staff leave it blank.
      const productSku = form.sku.trim() ? form.sku.trim().toUpperCase() : autoSku(form.name);
      if (mrpPaise === null || pricePaise === null) {
        throw new Error('Enter valid MRP and selling price amounts in rupees.');
      }
      if (pricePaise > mrpPaise) {
        throw new Error('Selling price cannot exceed MRP.');
      }
      if (form.variants.length === 0) {
        throw new Error('At least one variant is required.');
      }

      const mappedVariants = form.variants.map((v, vIndex) => {
        // Variant SKUs are auto-generated from the product SKU when left blank.
        const variantSku = v.sku.trim()
          ? v.sku.trim().toUpperCase()
          : [skuSegment(productSku), skuSegment(v.colourName), skuSegment(v.size), String(vIndex + 1)]
              .filter(Boolean)
              .join('-')
              .slice(0, 64);
        const vMrp = v.mrp.trim() ? rupeesToPaise(v.mrp) : mrpPaise;
        const vPrice = v.price.trim() ? rupeesToPaise(v.price) : pricePaise;
        if (vMrp === null || vPrice === null) {
          throw new Error(`Enter valid prices for variant ${variantSku}.`);
        }
        if (vPrice > vMrp) {
          throw new Error(`Selling price cannot exceed MRP on variant ${variantSku}.`);
        }

        const colour = v.colourName.trim()
          ? { name: v.colourName.trim(), hex: v.colourHex || '#8C6246' }
          : undefined;

        const base = {
          ...(colour ? { colour } : {}),
          size: v.size.trim(),
          sku: variantSku,
          mrp: vMrp,
          price: vPrice,
          ...(v.image ? { image: v.image } : {}),
          ...(v.imagePublicId ? { imagePublicId: v.imagePublicId } : {}),
        };

        if (isNew) {
          const stock = Number.parseInt(v.initialStock, 10);
          if (!Number.isInteger(stock) || stock < 0) {
            throw new Error(`Initial stock on ${variantSku} must be 0 or more.`);
          }
          return { ...base, stock };
        }
        if (v.id) {
          const stockDelta = Number.parseInt(v.stockDelta || '0', 10);
          if (!Number.isInteger(stockDelta)) {
            throw new Error(`Stock adjustment on ${variantSku} must be a whole number.`);
          }
          return { id: v.id, ...base, stockDelta };
        }
        const initialStock = Number.parseInt(v.initialStock || '0', 10);
        if (!Number.isInteger(initialStock) || initialStock < 0) {
          throw new Error(`Initial stock on ${variantSku} must be 0 or more.`);
        }
        return { ...base, initialStock };
      });

      const listing = mappedVariants.reduce((best, v) => (v.price < best.price ? v : best));

      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        sku: productSku,
        brand: form.brand.trim(),
        description: form.description,
        category: form.category || null,
        fabric: form.fabric.trim(),
        zariType: form.zariType.trim(),
        sareeLength: form.sareeLength.trim(),
        blouseLength: form.blouseLength.trim(),
        hasBlousePiece: form.hasBlousePiece,
        images: form.images.map((img) => ({
          url: img.url,
          alt: img.alt.trim(),
          ...(img.publicId ? { publicId: img.publicId } : {}),
        })),
        ...(form.videoUrl.trim() ? { videoUrl: form.videoUrl.trim() } : {}),
        mrp: listing.mrp,
        price: listing.price,
        flags: form.flags,
        addOns: form.addOns,
        tags: form.tags,
        // SEO is taken from the product name and description automatically when left blank.
        // Collapse newlines/tabs and avoid splitting UTF-16 surrogate pairs (emojis) at the cut.
        seo: {
          title: (form.seoTitle.trim() || form.name.trim())
            .replace(/\s+/g, ' ')
            .slice(0, 120)
            .replace(/[\uD800-\uDBFF]$/, '')
            .trim(),
          description: (form.seoDescription.trim() || form.description.trim())
            .replace(/\s+/g, ' ')
            .slice(0, 320)
            .replace(/[\uD800-\uDBFF]$/, '')
            .trim(),
        },
        status: form.status,
        variants: mappedVariants,
        ...(isNew && storeId ? { store: storeId } : {}),
        ...(!isNew ? { revision } : {}),
      };

      return isNew ? createAdminProduct(payload) : updateAdminProduct(initialProduct!.id, payload);
    },
    onSuccess: (saved) => {
      setConflictMessage('');
      setSaveError('');
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      void client.setQueryData(['admin-product', saved.id], saved);
      const nextForm = formFromProduct(saved);
      setForm(nextForm);
      setBaseline(JSON.stringify(nextForm));
      setRevision(saved.revision);
      markClean();
      toast(isNew ? 'Product created.' : 'Product saved.', 'success');
      if (isNew) {
        void navigate(`/products/${saved.id}`, { replace: true });
      } else {
        // After saving an existing product, return to where Cancel would go (the product list / store).
        void navigate(backTo);
      }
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

  const stockAdjustMutation = useMutation({
    mutationFn: ({ variantId, delta }: { variantId: string; delta: number }) =>
      adjustAdminVariantStock(initialProduct!.id, variantId, delta),
    onSuccess: (result) => {
      setForm((prev) => ({
        ...prev,
        variants: prev.variants.map((v) =>
          v.id === result.id ? { ...v, loadedStock: result.stock, stockDelta: '0' } : v,
        ),
      }));
      // Sync baseline loadedStock & stockDelta for that variant so instant stock adjustment doesn't falsely mark dirty.
      setBaseline((prevBaseline) => {
        const parsed = JSON.parse(prevBaseline) as ProductFormState;
        parsed.variants = parsed.variants.map((v) =>
          v.id === result.id ? { ...v, loadedStock: result.stock, stockDelta: '0' } : v,
        );
        return JSON.stringify(parsed);
      });
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      toast('Stock updated.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const duplicateMutation = useMutation({
    mutationFn: () => duplicateAdminProduct(initialProduct!.id),
    onSuccess: (copy) => {
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      toast('Product duplicated as draft.', 'success');
      markClean();
      void navigate(`/products/${copy.id}`);
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const archiveMutation = useMutation({
    mutationFn: () => archiveAdminProduct(initialProduct!.id, revision),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      void client.setQueryData(['admin-product', updated.id], updated);
      const nextForm = formFromProduct(updated);
      setForm(nextForm);
      setBaseline(JSON.stringify(nextForm));
      setRevision(updated.revision);
      toast('Product archived.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const handleGalleryUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingGallery(true);
    setGalleryError('');
    try {
      const uploadedItems: ImageFormItem[] = [];
      for (const file of Array.from(files)) {
        const res = await uploadAdminMedia(file);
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

  const moveVariant = (index: number, toIndex: number) => {
    setForm((prev) => {
      if (toIndex < 0 || toIndex >= prev.variants.length) return prev;
      const next = [...prev.variants];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(toIndex, 0, moved);
      return { ...prev, variants: next };
    });
  };

  const addTag = () => {
    const trimmed = tagInput.trim();
    if (!trimmed) return;
    setForm((prev) => {
      if (prev.tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) return prev;
      return { ...prev, tags: [...prev.tags, trimmed] };
    });
    setTagInput('');
  };

  const addBulkColour = (name: string, hex: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    setBulkColours((prev) =>
      prev.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())
        ? prev
        : [...prev, { name: cleanName, hex }],
    );
  };

  const generateBulkVariants = () => {
    setBulkError('');
    const sizes = [
      ...new Set(
        bulkSizesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
    if (bulkColours.length === 0 && sizes.length === 0) {
      setBulkError('Add at least one colour or one size to generate variants.');
      return;
    }
    const baseSku = skuSegment(form.sku) || skuSegment(form.name).slice(0, 20) || 'SKU';
    const existingKeys = new Set(
      form.variants.map((v) => JSON.stringify([v.colourName.trim().toLowerCase(), v.size.trim().toLowerCase()])),
    );
    const existingSkus = new Set(form.variants.map((v) => v.sku.trim().toUpperCase()));
    const coloursToUse = bulkColours.length > 0 ? bulkColours : [{ name: '', hex: '#8C6246' }];
    const sizesToUse = sizes.length > 0 ? sizes : [''];

    const generated: VariantFormItem[] = [];
    for (const c of coloursToUse) {
      for (const s of sizesToUse) {
        const comboKey = JSON.stringify([c.name.toLowerCase(), s.toLowerCase()]);
        if (existingKeys.has(comboKey)) continue;
        existingKeys.add(comboKey);

        const parts = [baseSku, skuSegment(c.name), skuSegment(s)].filter(Boolean);
        let candidateSku = parts.join('-').slice(0, 64) || 'VAR';
        let suffix = 2;
        while (existingSkus.has(candidateSku)) {
          candidateSku = `${parts.join('-').slice(0, 58)}-${suffix}`;
          suffix += 1;
        }
        existingSkus.add(candidateSku);

        generated.push({
          key: `gen-${Date.now()}-${generated.length}`,
          colourName: c.name,
          colourHex: c.hex,
          size: s,
          sku: candidateSku,
          mrp: form.mrp,
          price: form.price,
          loadedStock: 0,
          stockDelta: '0',
          initialStock: bulkInitialStock || '0',
          image: '',
          imagePublicId: '',
        });
      }
    }

    if (generated.length === 0) {
      setBulkError('All selected colour and size combinations already exist.');
      return;
    }

    setForm((prev) => {
      const onlyBlankStarter =
        prev.variants.length === 1 &&
        !prev.variants[0]?.id &&
        !prev.variants[0]?.sku &&
        !prev.variants[0]?.colourName &&
        !prev.variants[0]?.size;
      return {
        ...prev,
        variants: onlyBlankStarter ? generated : [...prev.variants, ...generated],
      };
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link to={backTo} className="text-sm font-semibold text-button hover:underline">
            {storeId ? '← Back to store' : '← Back to products'}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">
              {isNew ? 'New product' : form.name || 'Edit product'}
            </h1>
            {dirty && <Badge tone="gold">Unsaved changes</Badge>}
          </div>
        </div>
        {!isNew && initialProduct && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => duplicateMutation.mutate()}
              loading={duplicateMutation.isPending}
            >
              Duplicate
            </Button>
            {form.status !== 'archived' && (
              <Button
                variant="secondary"
                onClick={() => archiveMutation.mutate()}
                loading={archiveMutation.isPending}
              >
                Archive
              </Button>
            )}
          </div>
        )}
      </div>

      {changedElsewhere && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger bg-white p-4">
          <p className="text-sm font-semibold text-danger">
            Someone else saved this product while you were editing. Your changes are kept here, and saving will report a
            conflict.
          </p>
          <Button variant="secondary" onClick={onReload}>
            Reload latest (discards your changes)
          </Button>
        </div>
      )}

      {conflictMessage && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger bg-white p-4">
          <p className="text-sm font-semibold text-danger">{conflictMessage}</p>
          <Button variant="secondary" onClick={onReload}>
            Reload latest
          </Button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="text-lg font-semibold">Basic information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Product name"
              required
              maxLength={160}
              placeholder="e.g. Red Kanjivaram Silk Saree"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <Input
              label="Brand"
              maxLength={80}
              placeholder="e.g. Khushi Collections"
              value={form.brand}
              onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
            />
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ProductStatus }))}
              options={PRODUCT_STATUSES}
            />
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={categoryOptions}
            />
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
          <h2 className="text-lg font-semibold">Pricing & saree details</h2>
          <p className="text-sm text-muted">
            Prices are set on each variant below. The price shown in the store is the lowest variant price
            {listingPrice ? (
              <>
                : <strong>{formatMoney(listingPrice.price)}</strong> (MRP {formatMoney(listingPrice.mrp)}).
              </>
            ) : (
              '.'
            )}{' '}
            The two fields here only fill in new variants and variants left blank.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              label="MRP for new variants (₹)"
              required
              type="number"
              min="1"
              step="0.01"
              placeholder="e.g. 1999"
              value={form.mrp}
              onChange={(e) => setForm((f) => ({ ...f, mrp: e.target.value }))}
            />
            <Input
              label="Selling price for new variants (₹)"
              required
              type="number"
              min="1"
              step="0.01"
              placeholder="e.g. 1499"
              value={form.price}
              onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
            />
            <div>
              <Input
                label="Fabric"
                list="fabric-options"
                maxLength={80}
                placeholder="Pick a fabric or type your own…"
                value={form.fabric}
                onChange={(e) => setForm((f) => ({ ...f, fabric: e.target.value }))}
              />
              <datalist id="fabric-options">
                {FABRIC_OPTIONS.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
            <Select
              label="Zari type"
              value={form.zariType}
              onChange={(e) => setForm((f) => ({ ...f, zariType: e.target.value }))}
              options={pickOptions(ZARI_OPTIONS, form.zariType, 'Select zari type…')}
            />
            <Select
              label="Saree length"
              value={form.sareeLength}
              onChange={(e) => setForm((f) => ({ ...f, sareeLength: e.target.value }))}
              options={pickOptions(SAREE_LENGTH_OPTIONS, form.sareeLength, 'Select length…')}
            />
            <Select
              label="Blouse length"
              value={form.blouseLength}
              onChange={(e) => setForm((f) => ({ ...f, blouseLength: e.target.value }))}
              options={pickOptions(BLOUSE_LENGTH_OPTIONS, form.blouseLength, 'Select blouse length…')}
            />
          </div>
          <Checkbox
            label="Includes unstitched blouse piece"
            checked={form.hasBlousePiece}
            onChange={(e) => setForm((f) => ({ ...f, hasBlousePiece: e.target.checked }))}
          />
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="text-lg font-semibold">Paid add-ons</h2>
          <p className="text-sm text-muted">Offered with this product for the fee in the settings.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {PRODUCT_ADD_ONS.map((addOn) => (
              <Checkbox
                key={addOn.value}
                label={addOn.label}
                checked={form.addOns.includes(addOn.value)}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    addOns: e.target.checked ? [...f.addOns, addOn.value] : f.addOns.filter((item) => item !== addOn.value),
                  }))
                }
              />
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <h2 className="text-lg font-semibold">Flags & tags</h2>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {PRODUCT_FLAGS.map((flagOpt) => (
              <Checkbox
                key={flagOpt.value}
                label={flagOpt.label}
                checked={form.flags.includes(flagOpt.value)}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    flags: e.target.checked
                      ? [...f.flags, flagOpt.value]
                      : f.flags.filter((item) => item !== flagOpt.value),
                  }))
                }
              />
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <Input
                label="Tags"
                placeholder="Add a tag"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
            </div>
            <Button variant="secondary" onClick={addTag}>
              Add tag
            </Button>
          </div>
          {form.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {form.tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full bg-line px-3 py-1 text-xs font-semibold"
                >
                  {t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => setForm((f) => ({ ...f, tags: f.tags.filter((x) => x !== t) }))}
                    className="rounded-full p-0.5 hover:bg-white/60"
                  >
                    <X aria-hidden className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Media gallery</h2>
              <p className="text-xs text-muted">First image is used as the primary product card image.</p>
            </div>
            <div>
              <label htmlFor={galleryInputId} className="sr-only">
                Upload product images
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
          {uploadingGallery && <p className="text-sm text-muted">Uploading images…</p>}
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
                    <SafeImage
                      src={img.url}
                      alt={img.alt || form.name}
                      className="size-20 shrink-0 rounded-lg border border-admin-line object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      {idx === 0 && <Badge tone="gold">Primary</Badge>}
                      <Input
                        label={`Image ${idx + 1} alt text`}
                        value={img.alt}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            images: f.images.map((item, i) =>
                              i === idx ? { ...item, alt: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => moveImage(idx, 0)}
                        className="rounded-full border border-brown px-2.5 py-1 text-xs font-semibold text-button hover:bg-cream"
                      >
                        Make primary
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Move image ${idx + 1} earlier`}
                      disabled={idx === 0}
                      onClick={() => moveImage(idx, idx - 1)}
                      className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40"
                    >
                      <ArrowUp aria-hidden className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move image ${idx + 1} later`}
                      disabled={idx === form.images.length - 1}
                      onClick={() => moveImage(idx, idx + 1)}
                      className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40"
                    >
                      <ArrowDown aria-hidden className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove image ${idx + 1}`}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          images: f.images.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded-full border border-danger p-1.5 text-danger hover:bg-cream"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Input
            label="Video URL"
            placeholder="https://..."
            value={form.videoUrl}
            onChange={(e) => setForm((f) => ({ ...f, videoUrl: e.target.value }))}
          />
        </section>

        <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Variants & stock</h2>
              <p className="text-xs text-muted">
                {isNew
                  ? 'Set initial stock for each variant.'
                  : 'Adjust existing stock by delta so concurrent orders are never overwritten.'}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  variants: [...f.variants, emptyVariant(`new-${Date.now()}-${f.variants.length}`)],
                }))
              }
            >
              <Plus aria-hidden className="size-4" />
              Add variant
            </Button>
          </div>

          <div className="space-y-3 rounded-xl border border-admin-line bg-admin-page/40 p-4">
            <h3 className="text-sm font-semibold">Bulk variant generator</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Input
                      label="Colour name"
                      placeholder="e.g. Crimson"
                      value={bulkColourName}
                      onChange={(e) => setBulkColourName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="bulk-colour-hex" className="mb-1 block text-xs font-semibold">
                      Hex
                    </label>
                    <input
                      id="bulk-colour-hex"
                      type="color"
                      value={bulkColourHex}
                      onChange={(e) => setBulkColourHex(e.target.value)}
                      className="h-11 w-14 cursor-pointer rounded-xl border border-brown bg-white p-1"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      addBulkColour(bulkColourName, bulkColourHex);
                      setBulkColourName('');
                    }}
                  >
                    Add colour
                  </Button>
                </div>
                {colourAttrValues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {colourAttrValues.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => addBulkColour(val, bulkColourHex)}
                        className="rounded-full border border-admin-line bg-white px-2.5 py-0.5 text-xs hover:bg-cream"
                      >
                        + {val}
                      </button>
                    ))}
                  </div>
                )}
                {bulkColours.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {bulkColours.map((c) => (
                      <span
                        key={c.name}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold border border-admin-line"
                      >
                        <span
                          aria-hidden
                          className="size-3 rounded-full border border-admin-line"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                        <button
                          type="button"
                          aria-label={`Remove bulk colour ${c.name}`}
                          onClick={() =>
                            setBulkColours((prev) => prev.filter((item) => item.name !== c.name))
                          }
                        >
                          <X aria-hidden className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Input
                  label="Sizes (comma-separated)"
                  placeholder="Free Size, S, M, L"
                  value={bulkSizesText}
                  onChange={(e) => setBulkSizesText(e.target.value)}
                />
                {sizeAttrValues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {sizeAttrValues.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setBulkSizesText((prev) => {
                            const existing = prev
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            if (existing.some((s) => s.toLowerCase() === val.toLowerCase())) return prev;
                            return [...existing, val].join(', ');
                          })
                        }
                        className="rounded-full border border-admin-line bg-white px-2.5 py-0.5 text-xs hover:bg-cream"
                      >
                        + {val}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-32">
                    <Input
                      label="Initial stock"
                      type="number"
                      min="0"
                      value={bulkInitialStock}
                      onChange={(e) => setBulkInitialStock(e.target.value)}
                    />
                  </div>
                  <Button variant="secondary" onClick={generateBulkVariants}>
                    Generate variants
                  </Button>
                </div>
              </div>
            </div>
            {bulkError && (
              <p role="alert" className="text-xs text-danger">
                {bulkError}
              </p>
            )}
          </div>

          <div className="space-y-4">
            {form.variants.map((v, idx) => {
              const deltaNum = Number.parseInt(v.stockDelta || '0', 10) || 0;
              const previewStock = v.loadedStock + deltaNum;
              const imageOptions = [
                { value: '', label: 'Use primary product image' },
                ...form.images.map((img, i) => ({
                  value: img.url,
                  label: `Gallery image ${i + 1}${img.alt ? ` (${img.alt})` : ''}`,
                })),
              ];
              return (
                <div key={v.key} className="space-y-3 rounded-xl border border-admin-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      Variant {idx + 1} {v.id ? '' : '(New)'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Move variant ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveVariant(idx, idx - 1)}
                        className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40"
                      >
                        <ArrowUp aria-hidden className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move variant ${idx + 1} down`}
                        disabled={idx === form.variants.length - 1}
                        onClick={() => moveVariant(idx, idx + 1)}
                        className="rounded-full border border-brown p-1.5 text-button hover:bg-cream disabled:opacity-40"
                      >
                        <ArrowDown aria-hidden className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove variant ${idx + 1}`}
                        disabled={form.variants.length <= 1}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-full border border-danger p-1.5 text-danger hover:bg-cream disabled:opacity-40"
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Select
                      label={`Variant ${idx + 1} colour`}
                      value={v.colourName}
                      options={buildOptionList(DEFAULT_COLOURS, colourAttrValues, v.colourName, 'Select colour')}
                      onChange={(e) => {
                        const colourName = e.target.value;
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx
                              ? { ...item, colourName, colourHex: colourName ? hexForColour(colourName, item.colourHex) : item.colourHex }
                              : item,
                          ),
                        }));
                      }}
                    />
                    <Input
                      label={`Variant ${idx + 1} colour hex`}
                      value={v.colourHex}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx ? { ...item, colourHex: e.target.value } : item,
                          ),
                        }))
                      }
                    />
                    <Select
                      label={`Variant ${idx + 1} size`}
                      value={v.size}
                      options={buildOptionList(DEFAULT_SIZES, sizeAttrValues, v.size, 'Select size')}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx ? { ...item, size: e.target.value } : item,
                          ),
                        }))
                      }
                    />
                    <Input
                      label={`Variant ${idx + 1} SKU`}
                      placeholder="Auto-filled if left blank"
                      value={v.sku}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx ? { ...item, sku: e.target.value } : item,
                          ),
                        }))
                      }
                    />
                    <Input
                      label={`Variant ${idx + 1} MRP (₹)`}
                      type="number"
                      min="1"
                      step="0.01"
                      value={v.mrp}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx ? { ...item, mrp: e.target.value } : item,
                          ),
                        }))
                      }
                    />
                    <Input
                      label={`Variant ${idx + 1} price (₹)`}
                      type="number"
                      min="1"
                      step="0.01"
                      value={v.price}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx ? { ...item, price: e.target.value } : item,
                          ),
                        }))
                      }
                    />
                    <Select
                      label={`Variant ${idx + 1} image`}
                      value={v.image}
                      onChange={(e) => {
                        const selectedUrl = e.target.value;
                        const matched = form.images.find((img) => img.url === selectedUrl);
                        setForm((f) => ({
                          ...f,
                          variants: f.variants.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  image: selectedUrl,
                                  imagePublicId: matched?.publicId ?? '',
                                }
                              : item,
                          ),
                        }));
                      }}
                      options={imageOptions}
                    />

                    {v.id ? (
                      <div className="space-y-1">
                        <Input
                          label={`Variant ${idx + 1} stock adjustment (+/-)`}
                          type="number"
                          value={v.stockDelta}
                          hint={`Current stock: ${v.loadedStock}${deltaNum !== 0 ? ` → ${previewStock}` : ''}`}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              variants: f.variants.map((item, i) =>
                                i === idx ? { ...item, stockDelta: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                        {deltaNum !== 0 && (
                          <Button
                            variant="secondary"
                            loading={
                              stockAdjustMutation.isPending &&
                              stockAdjustMutation.variables?.variantId === v.id
                            }
                            onClick={() => stockAdjustMutation.mutate({ variantId: v.id!, delta: deltaNum })}
                          >
                            Apply stock
                          </Button>
                        )}
                      </div>
                    ) : (
                      <Input
                        label={`Variant ${idx + 1} initial stock`}
                        type="number"
                        min="0"
                        value={v.initialStock}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.map((item, i) =>
                              i === idx ? { ...item, initialStock: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {saveError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link to={backTo} className={buttonClass('secondary')}>
            Cancel
          </Link>
          <Button type="submit" loading={saveMutation.isPending}>
            {isNew ? 'Create product' : 'Save changes'}
          </Button>
        </div>
      </form>

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
