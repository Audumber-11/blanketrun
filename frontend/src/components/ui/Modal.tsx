import { useEffect, useRef, type ReactNode } from 'react';
import { XIcon } from './Icons';

interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Accessible dialog built on the native <dialog> element:
 * showModal() traps focus, the rest of the page becomes inert, and Escape closes it.
 * Mount the component to open it; unmount it to close it.
 */
export function Modal({ title, description, onClose, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);
  // The element that opened the dialog. Kept in a ref so React StrictMode's
  // extra setup/cleanup cycle does not overwrite it with a node inside the dialog.
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (restoreFocusRef.current === null) {
      restoreFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }

    if (!dialog.open) dialog.showModal();
    document.body.classList.add('overflow-hidden');

    return () => {
      // Removing the dialog from the DOM closes it. Do not call dialog.close()
      // here: that fires a native 'close' event, which would call onClose again
      // during React StrictMode's mount-check-unmount cycle.
      document.body.classList.remove('overflow-hidden');
      const target = restoreFocusRef.current;
      // Wait one tick so the dialog is removed first; a modal dialog blocks focus moves.
      window.setTimeout(() => {
        if (target?.isConnected) target.focus();
      }, 0);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="modal-title"
      aria-describedby={description ? 'modal-description' : undefined}
      onClose={() => onCloseRef.current()}
      onCancel={(event) => {
        event.preventDefault();
        onCloseRef.current();
      }}
      onMouseDown={(event) => {
        pressedBackdrop.current = event.target === dialogRef.current;
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === dialogRef.current) onCloseRef.current();
      }}
      className="m-auto w-[min(100vw-1.5rem,40rem)] max-w-none overflow-visible bg-transparent p-0 backdrop:bg-forest-950/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-[28px] border border-line bg-ivory-50 shadow-lift">
        <header className="flex items-start justify-between gap-4 border-b border-line/80 px-6 py-5 sm:px-8">
          <div>
            <h2 id="modal-title" className="font-display text-2xl tracking-tight text-forest-950">
              {title}
            </h2>
            {description && (
              <p id="modal-description" className="mt-1 text-sm leading-relaxed text-ink-soft">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Close dialog"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-ivory-100 text-ink-soft transition hover:bg-ivory-200 hover:text-forest-900"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </header>
        <div className="overflow-y-auto px-6 py-6 sm:px-8">{children}</div>
      </div>
    </dialog>
  );
}
