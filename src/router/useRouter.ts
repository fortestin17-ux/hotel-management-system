import { useState, useEffect } from 'react';
import { initialRedirect } from '../services/authRedirect';

export type PortalType = 'customer' | 'admin';

export interface RouteState {
  portal: PortalType;
  path: string; // e.g., '/customer/rooms', '/admin/calendar'
  params: Record<string, string>;
}

/**
 * Detects domain or path prefix to resolve portal type.
 */
export function getInitialPortal(): PortalType {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;

  // Domain check for future deployment
  if (hostname.startsWith('admin.')) {
    return 'admin';
  }

  // Path check for dev / preview mode
  if (pathname.startsWith('/admin')) {
    return 'admin';
  }

  return 'customer';
}

/**
 * Resolves where an OAuth or recovery redirect should land.
 *
 * The provider returns the browser to `/auth/callback`, which is not itself a
 * page. A recovery link must go to "set a new password" rather than into the
 * application; a normal sign-in goes to
 * the portal the round trip started from.
 */
export function resolveCallbackPath(): string {
  if (initialRedirect.kind === 'recovery') {
    return '/customer/reset-password';
  }
  return initialRedirect.portal === 'admin' ? '/admin/dashboard' : '/customer/my-bookings';
}

/** Normalises the landing URL into an in-app path. */
function resolveInitialPath(portal: PortalType): string {
  const pathname = window.location.pathname;

  if (pathname.startsWith('/auth/callback')) {
    return resolveCallbackPath();
  }

  if (pathname === '/' || pathname === '') {
    return portal === 'admin' ? '/admin/dashboard' : '/customer/home';
  }

  return pathname;
}

export function useAppRouter() {
  const [route, setRoute] = useState<RouteState>(() => {
    const portal = getInitialPortal();
    const path = resolveInitialPath(portal);

    return {
      portal: path.startsWith('/admin') ? 'admin' : portal,
      path,
      params: {}
    };
  });

  // Replace the callback URL so a refresh does not re-run the redirect logic
  // and the fragment is not left in the address bar.
  useEffect(() => {
    if (window.location.pathname.startsWith('/auth/callback')) {
      window.history.replaceState({}, '', route.path);
    }
    // Intentionally once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      let path = window.location.pathname;
      // B30: on an admin.* host a bare "/" still belongs to the admin portal.
      const portal: PortalType = path.startsWith('/admin')
        ? 'admin'
        : path.startsWith('/customer')
          ? 'customer'
          : getInitialPortal();
      if (path === '/' || path === '') {
        path = portal === 'admin' ? '/admin/dashboard' : '/customer/home';
      }
      setRoute({ portal, path, params: {} });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (newPath: string, options?: { replace?: boolean }) => {
    const portal: PortalType = newPath.startsWith('/admin')
      ? 'admin'
      : newPath.startsWith('/customer')
        ? 'customer'
        : getInitialPortal();

    if (options?.replace) {
      window.history.replaceState({}, '', newPath);
    } else {
      window.history.pushState({}, '', newPath);
    }

    setRoute({ portal, path: newPath, params: {} });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const switchPortal = (portal: PortalType) => {
    const targetPath = portal === 'admin' ? '/admin/dashboard' : '/customer/home';
    navigate(targetPath);
  };

  return {
    route,
    navigate,
    switchPortal
  };
}
