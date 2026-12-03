import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { ErrorState } from './ErrorState';

export function RouteError() {
  const error = useRouteError();
  useEffect(() => console.error('Page error', error), [error]);
  return (
    <ErrorState
      title="Something went wrong"
      message="This page could not be displayed."
      actionLabel="Reload page"
      onAction={() => window.location.reload()}
    />
  );
}
