"use client";

import { useState } from "react";
import { AnimatePresence, motion, type HTMLMotionProps } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { AnyIcon } from "./icons/icon";
import type { IconName } from "./icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { IconButton } from "./button";

export type ModalSize = "sm" | "md" | "lg" | "xl";

/** Larguras máximas. Em telas estreitas, o modal ocupa a largura toda menos 16px de cada lado. */
const sizeClasses: Record<ModalSize, string> = {
  sm: "max-w-[25rem]", // 400px: confirmações e formulários de um ou dois campos
  md: "max-w-[37.5rem]", // 600px: padrão
  lg: "max-w-[50rem]", // 800px: formulários longos, tabelas curtas
  xl: "max-w-[64rem]", // 1024px (adaptação do CRM): conteúdo largo, como o terminal de logs
};

/*
 * Peças compartilhadas com o ConfirmDialog.
 * Adaptações do CRM: fundo levemente acinzentado com borda (#186) e animação com Framer Motion
 * (entrada em fade + zoom, saída mais curta); o movimento reduzido vem do MotionConfig do app.
 */
export const blanketClasses = "fixed inset-0 z-blanket bg-blanket";

export const surfaceClasses = cn(
  "fixed top-1/2 left-1/2 z-modal flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col",
  "rounded-lg border border-default bg-surface text-default shadow-overlay outline-none",
);

export const blanketMotion: HTMLMotionProps<"div"> = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.3, ease: [0, 0, 0.2, 1] } },
  exit: { opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
};

export const surfaceMotion: HTMLMotionProps<"div"> = {
  initial: { opacity: 0, scale: 0.95 },
  animate: { opacity: 1, scale: 1, transition: { duration: 0.3, ease: [0, 0, 0.2, 1] } },
  exit: { opacity: 0, scale: 0.95, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
};

export const titleClasses = "text-heading-medium text-default";
export const descriptionClasses = "mt-050 text-body text-subtle";
export const footerClasses =
  "flex shrink-0 justify-end gap-100 px-300 pt-200 pb-300 max-sm:flex-col-reverse max-sm:[&>*]:w-full";

/** Estado de aberto que funciona controlado (open) ou não (defaultOpen): o AnimatePresence precisa saber. */
export function useOpenState(open: boolean | undefined, defaultOpen: boolean, onOpenChange?: (open: boolean) => void) {
  const [openState, setOpenState] = useState(defaultOpen);
  const isOpen = open ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  return [isOpen, setOpen] as const;
}

export type ModalProps = {
  /** Título, obrigatório: é o nome acessível do modal. */
  title: string;
  /**
   * Ícone na cor da marca à esquerda do título (adaptação do CRM): o que o modal faz (novo, editar,
   * histórico). Do registro ou, enquanto o registro não tem o ícone (#191), um componente do lucide.
   */
  icon?: IconName | LucideIcon;
  /** Ação destrutiva (abortar, excluir): o ícone do título fica vermelho em vez da cor da marca. */
  isDanger?: boolean;
  /** Uma frase de contexto abaixo do título. */
  description?: React.ReactNode;
  /** Elemento que abre o modal (normalmente um Button). Opcional quando o modal é controlado por open. */
  trigger?: React.ReactElement;
  /** Ações, alinhadas à direita: secundárias primeiro, a primária por último. */
  footer?: React.ReactNode;
  size?: ModalSize;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Rótulo do botão de fechar, para leitor de tela. */
  closeLabel?: string;
  /**
   * Cabeçalho próprio no lugar do título e do Fechar (adaptação do CRM), como a barra do terminal de logs.
   * O título continua sendo o nome acessível, só para leitor de tela.
   */
  header?: React.ReactNode;
  /** Esc antes de fechar: `event.preventDefault()` mantém o modal aberto (ex.: o Esc só limpa uma busca interna). */
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  className?: string;
  children?: React.ReactNode;
};

/**
 * Em formulários, o foco começa no primeiro campo do corpo. Sem campo, vai ao próprio painel (adaptação do CRM): no padrão do Radix ele cairia no botão Fechar, e a dica dele abriria sozinha.
 */
export function focusFirstField(event: Event) {
  const content = event.currentTarget as HTMLElement | null;
  const field = content?.querySelector<HTMLElement>(
    // Fora: campos escondidos, como o input de arquivo de uma área de soltar (react-dropzone), que tem tabindex -1.
    "[data-modal-body] :is(input, textarea, select):not([disabled]):not([type=hidden]):not([tabindex='-1'])",
  );
  event.preventDefault();
  (field ?? content)?.focus();
}

/**
 * Janela sobre a página para uma tarefa curta (criar, editar, detalhar) sem sair da tela.
 * Foco preso dentro do modal, Esc e clique fora fecham, e o foco volta a quem abriu.
 */
export function Modal({
  title,
  icon,
  isDanger,
  description,
  trigger,
  footer,
  size = "md",
  open,
  defaultOpen = false,
  onOpenChange,
  closeLabel = "Fechar",
  header,
  onEscapeKeyDown,
  className,
  children,
}: ModalProps) {
  const [isOpen, setOpen] = useOpenState(open, defaultOpen, onOpenChange);
  return (
    <Dialog.Root open={isOpen} onOpenChange={setOpen}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <AnimatePresence>
        {isOpen && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay forceMount asChild>
              <motion.div className={blanketClasses} {...blanketMotion} />
            </Dialog.Overlay>
            <Dialog.Content
              forceMount
              asChild
              onOpenAutoFocus={focusFirstField}
              onEscapeKeyDown={onEscapeKeyDown}
              // Sem descrição, o Radix não deve apontar para um elemento que não existe.
              {...(!description && { "aria-describedby": undefined })}
            >
              <motion.div className={cn(surfaceClasses, sizeClasses[size], className)} {...surfaceMotion}>
                {header ? (
                  <>
                    <Dialog.Title className="sr-only">{title}</Dialog.Title>
                    {description && <Dialog.Description className="sr-only">{description}</Dialog.Description>}
                    {header}
                  </>
                ) : (
                  <div className="flex shrink-0 items-start gap-200 px-300 pt-300 pb-200">
                    <div className="min-w-0 flex-1">
                      <Dialog.Title className={cn(titleClasses, icon && "flex items-center gap-100")}>
                        {icon && <AnyIcon icon={icon} className={isDanger ? "text-icon-danger" : "text-brand"} />}
                        {title}
                      </Dialog.Title>
                      {description && <Dialog.Description className={descriptionClasses}>{description}</Dialog.Description>}
                    </div>
                    <Dialog.Close asChild>
                      <IconButton icon="x" label={closeLabel} className="-mt-050 -mr-100" />
                    </Dialog.Close>
                  </div>
                )}

                {children && (
                  <div data-modal-body className="min-h-0 flex-1 overflow-y-auto px-300 py-050">
                    {children}
                  </div>
                )}

                {footer && <div className={footerClasses}>{footer}</div>}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Envolve um botão do rodapé para que ele feche o modal (ex.: Cancelar). */
export function ModalClose({ children }: { children: React.ReactElement }) {
  return <Dialog.Close asChild>{children}</Dialog.Close>;
}
