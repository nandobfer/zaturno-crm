"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Dialog } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { IconButton } from "./button";
import { blanketClasses, blanketMotion, descriptionClasses, focusFirstField, footerClasses, titleClasses, useOpenState } from "./modal";

export type DrawerSize = "sm" | "md" | "lg";

/** Larguras máximas. Em telas estreitas, o painel ocupa a tela toda. */
const sizeClasses: Record<DrawerSize, string> = {
  sm: "sm:max-w-[22.5rem]", // 360px: filtros
  md: "sm:max-w-[30rem]", // 480px: padrão, detalhes de um registro
  lg: "sm:max-w-[40rem]", // 640px: formulários longos
};

export type DrawerProps = {
  /** Título, obrigatório: é o nome acessível do painel. */
  title: string;
  description?: React.ReactNode;
  trigger?: React.ReactElement;
  /** Ações, fixas no rodapé: secundárias primeiro, a primária por último. */
  footer?: React.ReactNode;
  /** Lado de onde o painel entra. */
  side?: "right" | "left";
  size?: DrawerSize;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  closeLabel?: string;
  className?: string;
  children?: React.ReactNode;
};

/**
 * Painel lateral sobre a página, para uma tarefa que precisa de mais altura que um modal:
 * filtros, detalhes de um registro, um formulário longo. Mesmo comportamento do Modal
 * (foco preso, Esc e clique fora fecham, foco volta a quem abriu), entrando pelo lado.
 */
export function Drawer({
  title,
  description,
  trigger,
  footer,
  side = "right",
  size = "md",
  open,
  defaultOpen = false,
  onOpenChange,
  closeLabel = "Fechar",
  className,
  children,
}: DrawerProps) {
  const [isOpen, setOpen] = useOpenState(open, defaultOpen, onOpenChange);
  const offscreen = side === "right" ? "100%" : "-100%";
  return (
    <Dialog.Root open={isOpen} onOpenChange={setOpen}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <AnimatePresence>
        {isOpen && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay forceMount asChild>
              <motion.div className={blanketClasses} {...blanketMotion} />
            </Dialog.Overlay>
            <Dialog.Content forceMount asChild onOpenAutoFocus={focusFirstField} {...(!description && { "aria-describedby": undefined })}>
              {/* Adaptações do CRM: entra pelo lado com Framer Motion; fundo levemente acinzentado com borda (#186). */}
              <motion.div
                initial={{ x: offscreen }}
                animate={{ x: 0, transition: { duration: 0.3, ease: [0, 0, 0.2, 1] } }}
                exit={{ x: offscreen, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
                className={cn(
                  "fixed inset-y-0 z-modal flex w-full flex-col border-default bg-surface text-default shadow-overlay outline-none",
                  // App instalado (ZC-49): cabeçalho e rodapé fora do notch e da barra de gestos.
                  side === "right" ? "right-0 border-l safe-area-r" : "left-0 border-r safe-area-l",
                  "safe-area-y",
                  sizeClasses[size],
                  className,
                )}
              >
                <div className="flex shrink-0 items-start gap-200 border-b border-default px-300 pt-300 pb-200">
                  <div className="min-w-0 flex-1">
                    <Dialog.Title className={titleClasses}>{title}</Dialog.Title>
                    {description && <Dialog.Description className={descriptionClasses}>{description}</Dialog.Description>}
                  </div>
                  <Dialog.Close asChild>
                    <IconButton icon="x" label={closeLabel} className="-mt-050 -mr-100" />
                  </Dialog.Close>
                </div>
                {children && (
                  <div data-modal-body className="min-h-0 flex-1 overflow-y-auto px-300 py-250">
                    {children}
                  </div>
                )}
                {footer && <div className={cn(footerClasses, "border-t border-default")}>{footer}</div>}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Envolve um botão do rodapé para que ele feche o painel (ex.: Cancelar). */
export function DrawerClose({ children }: { children: React.ReactElement }) {
  return <Dialog.Close asChild>{children}</Dialog.Close>;
}
