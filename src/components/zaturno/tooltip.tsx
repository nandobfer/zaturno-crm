"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";

/** Última interação da pessoa: teclado ou ponteiro. Um só par de ouvintes para a página toda. */
let lastInputWasKeyboard = false;
let tracking = false;

function trackKeyboardUse() {
  if (tracking) return;
  tracking = true;
  document.addEventListener("keydown", () => (lastInputWasKeyboard = true), true);
  document.addEventListener("pointerdown", () => (lastInputWasKeyboard = false), true);
}

export type TooltipProps = {
  /**
   * Texto curto, ou poucas linhas (adaptação do CRM, ADR 0005: resumo de permissões, status de integração). Nunca
   * coloque na dica algo que a pessoa precisa para concluir a tarefa.
   */
  content: React.ReactNode;
  /** O elemento que recebe a dica: precisa aceitar foco (botão, link). */
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  /** Espera antes de aparecer, em milissegundos. */
  delay?: number;
};

/**
 * Dica ao passar o mouse ou focar com o teclado. Esc fecha. Serve para dar nome a botões só com ícone
 * ou completar um rótulo curto; não serve para conteúdo interativo.
 * Adaptações do CRM (ADR 0005): dica clara com borda (#186), até 320px como as dicas de hoje, entrada/saída com
 * Framer Motion e foco só pelo teclado: o foco que o sistema move sozinho (ao abrir um modal, ou de volta ao botão
 * ao fechar) não abre a dica.
 */
export function Tooltip({ content, children, side = "top", delay = 400 }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const hovering = useRef(false);
  useEffect(trackKeyboardUse, []);

  const changeOpen = (next: boolean) => {
    // Abre com o mouse em cima ou com foco vindo do teclado; foco por clique ou movido pelo sistema, não.
    if (next && !hovering.current && !lastInputWasKeyboard) return;
    setOpen(next);
  };

  return (
    <TooltipPrimitive.Provider delayDuration={delay} skipDelayDuration={300}>
      <TooltipPrimitive.Root open={open} onOpenChange={changeOpen}>
        <TooltipPrimitive.Trigger
          asChild
          onPointerEnter={() => (hovering.current = true)}
          onPointerLeave={() => (hovering.current = false)}
        >
          {children}
        </TooltipPrimitive.Trigger>
        <AnimatePresence>
          {open && (
            <TooltipPrimitive.Portal forceMount>
              <TooltipPrimitive.Content forceMount asChild side={side} sideOffset={6} collisionPadding={8}>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1 }}
                  className={cn(
                    "z-tooltip max-w-[20rem] rounded-md border border-default bg-surface-overlay px-100 py-050 text-body-small text-default shadow-overlay select-none",
                  )}
                >
                  {content}
                </motion.div>
              </TooltipPrimitive.Content>
            </TooltipPrimitive.Portal>
          )}
        </AnimatePresence>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
