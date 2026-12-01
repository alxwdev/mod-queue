import type { ReactNode } from 'react';

type PageHeaderProps = {
  title: string;
  /** The buttons of the page, next to the title. */
  actions?: ReactNode;
};

/** The title at the top of a console page (the page's only `h1`) and the actions of the page. */
export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 md:mb-6">
      <h1 className="text-xl font-semibold">{title}</h1>
      {actions}
    </div>
  );
}
