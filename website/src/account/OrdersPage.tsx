import { buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Link } from 'react-router';
import { paths } from '../route-map';

/** Orders exist from S07 on. */
export function OrdersPage() {
  return (
    <EmptyState
      title="No orders yet"
      message="Orders you place are listed here."
      action={
        <Link to={paths.products} className={buttonClass()}>
          Browse products
        </Link>
      }
    />
  );
}
