import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { view } from '../bridge';
import { Navigation, screens, type Screen } from './navigation';
export type { Screen } from './navigation';
export function Feature({
  screens: visible,
  children,
}: {
  screens: Screen[];
  children: ReactNode;
}) {
  const nav = useContext(Navigation);
  return <div hidden={Boolean(nav && !visible.includes(nav.screen))}>{children}</div>;
}
export function ProductShell({
  screen,
  select,
  selected,
  decisions,
  onSelectDecision,
  children,
}: {
  screen: Screen;
  select: (v: Screen) => void;
  selected?: { id: string; title: string; version: number };
  decisions: { id: string; title: string }[];
  onSelectDecision: (id: string) => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null),
    mobile = useRef<HTMLDetailsElement>(null),
    ownedFocus = useRef(false);
  useEffect(() => {
    try {
      void view.theme?.enable().catch(() => {});
    } catch {
      /* Local/nonhost presentation falls back to system colors. */
    }
  }, []);
  useEffect(() => {
    if (ownedFocus.current) {
      heading.current?.focus();
      ownedFocus.current = false;
    }
  }, [screen]);
  function navigate(v: Screen) {
    ownedFocus.current = true;
    select(v);
    if (mobile.current) mobile.current.open = false;
  }
  const menu = (
    <>
      {Object.entries(screens).map(([key, label]) => (
        <button
          type="button"
          key={key}
          aria-current={screen === key ? 'page' : undefined}
          onClick={() => navigate(key as Screen)}
        >
          {label}
        </button>
      ))}
    </>
  );
  return (
    <Navigation.Provider value={{ screen, select }}>
      <div
        className="product-shell"
        onClick={(e) => {
          const link = (e.target as HTMLElement).closest('a[href^="#"]');
          const target = link?.getAttribute('href');
          const routes: Record<string, Screen> = {
            '#dependency-workspaces-heading': 'dependencies',
            '#commitments-heading': 'commitments',
            '#organizational-context-heading': 'map',
            '#my-work-heading': 'work',
            '#resolution-cases-heading': 'cases',
            '#consequence-timeline-heading': 'timeline',
          };
          if (target && routes[target]) {
            e.preventDefault();
            navigate(routes[target]);
          }
        }}
      >
        <a
          className="skip-link"
          href="#product-page-heading"
          onClick={() => heading.current?.focus()}
        >
          Skip to page content
        </a>
        <aside className="product-sidebar">
          <p className="product-brand">ImpactLedger</p>
          <p>Decision consequences, owned.</p>
          <nav aria-label="Primary navigation" className="desktop-navigation">
            {menu}
          </nav>
          <details ref={mobile} className="mobile-navigation">
            <summary>Navigate ImpactLedger</summary>
            <nav aria-label="Mobile navigation">{menu}</nav>
          </details>
        </aside>
        <div className="product-content">
          <header className="product-heading">
            <nav aria-label="Breadcrumb">
              <button type="button" onClick={() => navigate('decisions')}>
                Decision register
              </button>
              {selected && (
                <span>
                  {' '}
                  / {selected.title} · v{selected.version}
                </span>
              )}
              <span> / {screens[screen]}</span>
            </nav>
            <h1 id="product-page-heading" ref={heading} tabIndex={-1}>
              {screens[screen]}
            </h1>
            <label>
              Selected decision
              <select
                value={selected?.id ?? ''}
                onChange={(e) => e.target.value && onSelectDecision(e.target.value)}
              >
                <option value="">Select an observed decision</option>
                {[
                  ...new Map(
                    [...decisions, ...(selected ? [selected] : [])].map((d) => [d.id, d]),
                  ).values(),
                ].map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </label>
            {screen !== 'overview' && screen !== 'work' && screen !== 'decisions' && !selected && (
              <p>Select a decision from the bounded register to use this screen.</p>
            )}
          </header>
          {children}
        </div>
      </div>
    </Navigation.Provider>
  );
}
