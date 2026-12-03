import { cx } from '@shared/cx';

interface Props {
  html: string;
  className?: string;
}

/** Renders server-sanitised CMS HTML with consistent spacing and typography. */
export function SanitisedHtml({ html, className }: Props) {
  return (
    <div
      className={cx(
        'space-y-4 leading-relaxed text-dark [&_a]:font-semibold [&_a]:text-button [&_a]:underline [&_h2]:mt-6 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:text-xl [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6',
        className,
      )}
      // Content is sanitised by backend/src/modules/content/sanitise.ts on both write and read.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
