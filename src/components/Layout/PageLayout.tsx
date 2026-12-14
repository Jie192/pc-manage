import type { ReactNode } from 'react';

interface PageLayoutProps {
  /** Fixed top header area (title, back button, subtitle, primary actions) that never scrolls away. */
  header: ReactNode;
  /** Main page content area below the fixed header. */
  children: ReactNode;
  /**
   * When true (default), the content pane scrolls independently below the fixed header.
   * When false, the content pane stays flex viewport-fitted so inner virtualized tables handle scrolling.
   */
  scrollBody?: boolean;
  /** Spacing/layout classes applied to the body content wrapper. */
  bodyClassName?: string;
}

/**
 * Unified desktop page shell: pins the page header at the top while keeping
 * scrolling strictly scoped to the content pane beneath it.
 */
export function PageLayout({
  header,
  children,
  scrollBody = true,
  bodyClassName = 'space-y-5',
}: PageLayoutProps) {
  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="shrink-0 px-5 md:px-6 pb-4">{header}</div>
      {scrollBody ? (
        <div className="pc-scroll-pane flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 md:px-6 pb-5">
          <div className={bodyClassName}>{children}</div>
        </div>
      ) : (
        <div
          className={`flex-1 min-h-0 overflow-hidden px-5 md:px-6 pb-3.5 flex flex-col ${bodyClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
