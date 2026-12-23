'use client';

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DiscardDialog } from '@/components/ui/discard-dialog';
import { touchedProps } from '@/lib/touched';

type UnsavedContext = {
  setDirty: (id: string, dirty: boolean) => void;
  /** Runs `go` right away, or after the person agrees to lose unsaved work. */
  confirmLeave: (go: () => void) => void;
};

const Context = createContext<UnsavedContext>({ setDirty: () => {}, confirmLeave: go => go() });

/**
 * Asks before leaving a page with unsaved work: menu and other links, the browser's
 * Back button, and closing or reloading the tab (there the browser shows its own message).
 * Pages opt in with useUnsavedChanges or <UnsavedForm>.
 */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const dirtyIds = useRef(new Set<string>());
  // While there is unsaved work, a copy of the current history entry sits on top, so
  // Back lands on the same page and we get to ask before really leaving.
  const hasBackStop = useRef(false);
  const leaving = useRef(false);
  const [pending, setPending] = useState<(() => void) | null>(null);

  const addBackStop = () => {
    if (hasBackStop.current) return;
    hasBackStop.current = true;
    window.history.pushState(window.history.state, '', window.location.href);
  };

  const setDirty = useCallback((id: string, dirty: boolean) => {
    if (dirty) {
      dirtyIds.current.add(id);
      addBackStop();
    } else {
      dirtyIds.current.delete(id);
    }
  }, []);

  const confirmLeave = useCallback((go: () => void) => {
    if (dirtyIds.current.size === 0) go();
    else setPending(() => go);
  }, []);

  useEffect(() => {
    hasBackStop.current = false;
    leaving.current = false;
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (dirtyIds.current.size === 0 || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      // Other sites go through beforeunload; links to this same page don't lose anything
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      const href = url.pathname + url.search + url.hash;
      setPending(() => () => (hasBackStop.current ? router.replace(href) : router.push(href)));
    };

    const onPopState = (e: PopStateEvent) => {
      if (!hasBackStop.current) return;
      hasBackStop.current = false;
      // Same page, one entry down: nothing for the router to do
      e.stopImmediatePropagation();
      if (dirtyIds.current.size === 0) {
        window.history.back();
        return;
      }
      addBackStop();
      setPending(() => () => {
        hasBackStop.current = false;
        window.history.go(-2);
      });
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyIds.current.size === 0 || leaving.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    // Capture on window runs before Next's own link and history handlers
    window.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPopState, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [router]);

  const value = useMemo(() => ({ setDirty, confirmLeave }), [setDirty, confirmLeave]);

  return (
    <Context.Provider value={value}>
      {children}
      <DiscardDialog
        open={pending !== null}
        title="Leave this page?"
        discardLabel="Leave without saving"
        onKeep={() => setPending(null)}
        onDiscard={() => {
          leaving.current = true;
          pending?.();
          setPending(null);
        }}
      />
    </Context.Provider>
  );
}

export function useConfirmLeave() {
  return useContext(Context).confirmLeave;
}

/** Marks the page as having unsaved work while `dirty` is true. */
export function useUnsavedChanges(dirty: boolean) {
  const { setDirty } = useContext(Context);
  const id = useId();
  useEffect(() => {
    setDirty(id, dirty);
    return () => setDirty(id, false);
  }, [id, dirty, setDirty]);
}

/** Wraps a form page: once anything in it is typed or picked, leaving asks first. */
export function UnsavedForm({ children }: { children: ReactNode }) {
  const [touched, setTouched] = useState(false);
  useUnsavedChanges(touched);
  return (
    <div className="contents" {...touchedProps(() => setTouched(true))}>
      {children}
    </div>
  );
}
