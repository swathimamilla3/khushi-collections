// DEVELOPMENT FIXTURE: component gallery, removed from production builds.
import { Accordion } from '@shared/ui/Accordion';
import { Badge } from '@shared/ui/Badge';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { Drawer, Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Checkbox, Input, Radio, Select } from '@shared/ui/Field';
import { Pagination } from '@shared/ui/Pagination';
import { Price } from '@shared/ui/Price';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import { devProducts } from './dev-store';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="py-6">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Component() {
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null);
  const [params] = useSearchParams();
  const toast = useToast();
  return (
    <>
      <div data-fullwidth className="bg-line">
        <div className="page-container py-10">
          <p className="eyebrow text-button">DEV_FIXTURE full-width section</p>
          <h1 className="text-4xl font-semibold">
            Component <span className="text-brown">gallery</span>
          </h1>
        </div>
      </div>
      <div className="page-container">
        <Block title="Breadcrumb">
          <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Products', href: '/products' }, { label: 'A long product name that has to wrap on small screens' }]} />
        </Block>
        <Block title="Buttons">
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => toast('Saved')}>Success toast</Button>
            <Button variant="secondary" onClick={() => toast('Something failed', 'error')}>Error toast</Button>
            <Button variant="gold" onClick={() => setModal(true)}>Open modal</Button>
            <Button onClick={() => setDrawer('left')}>Left drawer</Button>
            <Button onClick={() => setDrawer('right')}>Right drawer</Button>
            <Button disabled>Disabled</Button>
            <Button loading>Loading</Button>
          </div>
        </Block>
        <Block title="Fields">
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Name" hint="As on your ID" />
            <Input label="Email" type="email" error="Enter a valid email" />
            <Select label="Size" options={[{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }]} />
            <div>
              <Checkbox label="In stock only" />
              <Radio name="r" label="Newest" defaultChecked />
              <Radio name="r" label="Popular" />
            </div>
          </div>
        </Block>
        <Block title="Badges and price">
          <div className="flex flex-wrap items-center gap-3">
            <Badge>New</Badge>
            <Badge tone="dark">Sold out</Badge>
            <Badge tone="muted">Draft</Badge>
            <Price price={12345600} mrp={20000000} />
          </div>
        </Block>
        <Block title="Carousel of product cards">
          <Carousel label="Fixture products">
            {devProducts.map((product) => (
              <ProductCard key={product.href} product={product} />
            ))}
          </Carousel>
        </Block>
        <Block title="Pagination">
          <Pagination page={Number(params.get('page')) || 5} pageCount={20} hrefFor={(p) => `?page=${p}`} />
        </Block>
        <Block title="Accordion">
          <Accordion title="First question">First answer</Accordion>
          <Accordion title="Second question">Second answer</Accordion>
        </Block>
        <Block title="Skeleton">
          <Skeleton className="h-24 w-full" />
        </Block>
        <EmptyState title="Nothing here yet" message="Empty state" />
        <ErrorState title="Could not load" message="Error state" actionLabel="Try again" onAction={() => toast('Retried')} />
      </div>
      <Modal open={modal} onClose={() => setModal(false)} title="Example modal">
        <Input label="Inside modal" />
        <Button className="mt-4" onClick={() => setModal(false)}>Done</Button>
      </Modal>
      <Drawer side={drawer ?? 'left'} open={drawer !== null} onClose={() => setDrawer(null)} title="Example drawer">
        <Button onClick={() => setDrawer(null)}>Done</Button>
      </Drawer>
    </>
  );
}
