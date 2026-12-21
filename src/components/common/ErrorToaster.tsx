import React, { useEffect, useState } from 'react';

export const OPERATION_ERROR_EVENT = 'sample:operation-error';

/** Tell the user an operation failed. Safe to call from anywhere (B15). */
export function reportOperationError(message: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPERATION_ERROR_EVENT, { detail: message }));
}

interface Toast { id: number; message: string }

/** Minimal global toast stack for failed operations. Mount once, near the app root. */
export const ErrorToaster: React.FC = () => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let seq = 0;
    const onError = (e: Event) => {
      const message = String((e as CustomEvent).detail || 'Something went wrong.');
      const id = ++seq + Date.now();
      setToasts(cur => [...cur.filter(t => t.message !== message), { id, message }].slice(-3));
      window.setTimeout(() => setToasts(cur => cur.filter(t => t.id !== id)), 6000);
    };
    window.addEventListener(OPERATION_ERROR_EVENT, onError);
    return () => window.removeEventListener(OPERATION_ERROR_EVENT, onError);
  }, []);

  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm" role="alert" aria-live="assertive">
      {toasts.map(t => (
        <div key={t.id} className="bg-red-700 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-xl flex items-start gap-3">
          <span className="flex-1">{t.message}</span>
          <button
            onClick={() => setToasts(cur => cur.filter(x => x.id !== t.id))}
            className="opacity-80 hover:opacity-100"
            aria-label="Dismiss"
          >✕</button>
        </div>
      ))}
    </div>
  );
};
