"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertDialog } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { Button } from "./button";
import { ErrorMessage } from "./field";
import { blanketClasses, blanketMotion, descriptionClasses, footerClasses, surfaceClasses, surfaceMotion, titleClasses } from "./modal";

export type ConfirmDialogProps = {
  /** Pergunta ou ação, com o objeto: "Excluir a filial Sorriso?". */
  title: string;
  /** Consequência da ação: o que acontece e se dá para desfazer. */
  description: React.ReactNode;
  /** Verbo da ação, igual ao botão que abriu: "Excluir filial". */
  confirmLabel: string;
  cancelLabel?: string;
  /** danger para ações destrutivas; primary para as demais confirmações. */
  appearance?: "danger" | "primary";
  /**
   * Executa a ação. Se devolver uma Promise, o botão mostra carregamento e o diálogo só fecha quando ela termina.
   * Se a Promise falhar, o diálogo continua aberto e mostra o erro.
   */
  onConfirm: () => void | Promise<void>;
  /** Mensagem quando onConfirm falha. */
  errorMessage?: string;
  trigger?: React.ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Confirmação de uma ação crítica. Não fecha ao clicar fora, e o foco começa em Cancelar,
 * para que Enter nunca execute a ação sem querer. Adaptação do CRM (ADR 0005): animação com Framer Motion.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancelar",
  appearance = "danger",
  onConfirm,
  errorMessage = "Não foi possível concluir. Tente de novo.",
  trigger,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
}: ConfirmDialogProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = openProp ?? openState;

  function setOpen(next: boolean) {
    // Durante a execução, o diálogo não fecha (nem por Esc).
    if (pending) return;
    if (next) setFailed(false);
    setOpenState(next);
    onOpenChange?.(next);
  }

  async function confirm(event: React.MouseEvent) {
    // O Action do Radix fecharia na hora; quem fecha é o fim da ação.
    event.preventDefault();
    setFailed(false);
    setPending(true);
    try {
      await onConfirm();
      setPending(false);
      setOpenState(false);
      onOpenChange?.(false);
    } catch {
      setPending(false);
      setFailed(true);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      {trigger && <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>}
      <AnimatePresence>
        {open && (
          <AlertDialog.Portal forceMount>
            <AlertDialog.Overlay forceMount asChild>
              <motion.div className={blanketClasses} {...blanketMotion} />
            </AlertDialog.Overlay>
            <AlertDialog.Content forceMount asChild>
              <motion.div className={cn(surfaceClasses, "max-w-[25rem]")} {...surfaceMotion}>
                <div className="px-300 pt-300 pb-200">
                  <AlertDialog.Title className={titleClasses}>{title}</AlertDialog.Title>
                  <AlertDialog.Description className={descriptionClasses}>{description}</AlertDialog.Description>
                  {failed && (
                    <div role="alert" className="mt-150">
                      <ErrorMessage>{errorMessage}</ErrorMessage>
                    </div>
                  )}
                </div>
                <div className={footerClasses}>
                  <AlertDialog.Cancel asChild>
                    <Button disabled={pending}>{cancelLabel}</Button>
                  </AlertDialog.Cancel>
                  <AlertDialog.Action asChild>
                    <Button appearance={appearance} isLoading={pending} onClick={confirm}>
                      {confirmLabel}
                    </Button>
                  </AlertDialog.Action>
                </div>
              </motion.div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        )}
      </AnimatePresence>
    </AlertDialog.Root>
  );
}
