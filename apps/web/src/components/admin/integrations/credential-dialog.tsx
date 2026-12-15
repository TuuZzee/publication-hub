"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useRef } from "react";

export function CredentialDialog({
  title,
  description,
  preventCancel,
  onDismiss,
  children,
}: {
  title: string;
  description: string;
  preventCancel: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    element?.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
  }, [title]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto max-h-[calc(100%-2rem)] w-[min(29rem,calc(100%-2rem))] overflow-auto rounded-md border border-input bg-background p-6 text-foreground backdrop:bg-black/55"
      onCancel={(event) => {
        event.preventDefault();
        if (!preventCancel) onDismiss();
      }}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      <p id={descriptionId} className="my-3 text-sm text-muted-foreground">
        {description}
      </p>
      {children}
    </dialog>
  );
}
