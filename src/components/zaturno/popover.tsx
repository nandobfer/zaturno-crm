"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { IconButton } from "./button";
import { useOpenState } from "./modal";

/** Adaptação do CRM (ADR 0005): o painel abre e fecha com Framer Motion. */
const popMotion = {
  initial: { opacity: 0, scale: 0.95 },
  animate: { opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } },
  exit: { opacity: 0, transition: { duration: 0.1, ease: [0.4, 0, 1, 1] } },
} as const;


export type PopoverProps = {
  /** Elemento que abre (um botão). */
  trigger: React.ReactElement;
  /** Título, obrigatório: nome acessível do painel. */
  title: string;
  /** Esconde o título na tela (continua para leitor de tela). */
  isTitleHidden?: boolean;
  children: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Largura (CSS). Padrão: 20rem. */
  width?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  closeLabel?: string;
  className?: string;
};

/**
 * Painel que abre ao clicar, preso a um botão: detalhes rápidos, um filtro curto, ações sobre um item.
 * Diferente da Tooltip, pode ter conteúdo interativo. Esc e clique fora fecham, e o foco volta ao botão.
 */
export function Popover({
  trigger,
  title,
  isTitleHidden,
  children,
  side = "bottom",
  align = "start",
  width = "20rem",
  open,
  defaultOpen = false,
  onOpenChange,
  closeLabel = "Fechar",
  className,
}: PopoverProps) {
  const [isOpen, setOpen] = useOpenState(open, defaultOpen, onOpenChange);
  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <AnimatePresence>
        {isOpen && (
          <PopoverPrimitive.Portal forceMount>
            <PopoverPrimitive.Content
              forceMount
              asChild
              side={side}
              align={align}
              sideOffset={6}
              collisionPadding={8}
              aria-label={title}
              // O foco vai ao painel, não ao botão Fechar: a tooltip do botão engoliria o primeiro Esc.
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                (event.currentTarget as HTMLElement | null)?.focus();
              }}
              tabIndex={-1}
            >
              <motion.div
                {...popMotion}
                style={{ width }}
                className={cn(
                  "z-popover flex max-w-[calc(100vw-1rem)] flex-col gap-150 rounded-md border border-default bg-surface-overlay p-200 text-default shadow-overlay outline-none",
                  className,
                )}
              >
                <div className={cn("flex items-start justify-between gap-150", isTitleHidden && "sr-only")}>
                  <p className="text-heading-xsmall">{title}</p>
                  <PopoverPrimitive.Close asChild>
                    <IconButton icon="x" label={closeLabel} size="sm" className="-mt-050 -mr-075" />
                  </PopoverPrimitive.Close>
                </div>
                <div className="text-body">{children}</div>
              </motion.div>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        )}
      </AnimatePresence>
    </PopoverPrimitive.Root>
  );
}
