import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonStyles =
  "inline-flex min-h-10 items-center justify-center rounded-md border border-input bg-card px-4 py-2 text-sm font-medium text-card-foreground hover:bg-background hover:text-primary disabled:opacity-50";

export function Button({ className, type = "button", ...props }: ComponentProps<"button">) {
  return (
    <button data-slot="button" className={cn(buttonStyles, className)} type={type} {...props} />
  );
}
