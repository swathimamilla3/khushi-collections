import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { ErrorMessage } from './ErrorMessage';

export function RouteError() {
  const error = useRouteError();
  useEffect(() => console.error('Page error', error), [error]);
  return (
    <ErrorMessage
      title="Something went wrong"
      message="This page could not be displayed."
      actionLabel="Reload page"
      onAction={() => window.location.reload()}
    />
  );
}
