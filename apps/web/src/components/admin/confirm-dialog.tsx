"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

export type Confirmation = "unpublish" | "delete" | "reload";

export function ConfirmDialog({
  action,
  onClose,
  onConfirm,
}: {
  action: Confirmation | null;
  onClose: () => void;
  onConfirm: (action: Confirmation) => void;
}) {
  const t = useTranslations("admin");
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();

  useEffect(() => {
    if (action && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      cancel.current?.focus();
    }
  }, [action]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      aria-describedby={description}
      className="m-auto w-[min(27rem,calc(100%-2rem))] rounded-md border border-input bg-background p-6 text-foreground backdrop:bg-black/55"
      onClose={onClose}
    >
      {action && (
        <>
          <h2 id={title} className="text-lg font-semibold">
            {t(`confirm.${action}`)}
          </h2>
          <p id={description} className="mt-2 text-sm text-muted-foreground">
            {t(`confirm.${action}Body`)}
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <Button ref={cancel} onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </Button>
            <Button
              onClick={() => {
                dialog.current?.close();
                onConfirm(action);
              }}
            >
              {t(action)}
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
