"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { AnyIcon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { IconButton, type ButtonSize } from "./button";

export type ActionMenuItem =
  | {
      label: string;
      /** Ícone do registro ou, enquanto faltar nele (#191), um componente do lucide. */
      icon?: IconName | LucideIcon;
      /**
       * Uma linha abaixo do rótulo explicando a opção (adaptação do CRM, ADR 0005), como nos menus de importar e exportar.
       * Com descrição, o ícone fica na cor da marca e alinhado ao rótulo.
       */
      description?: React.ReactNode;
      onSelect: () => void;
      /** Ação destrutiva (excluir): texto e ícone em vermelho. Confirme antes de executar. */
      isDanger?: boolean;
      disabled?: boolean;
    }
  | { type: "separator" };

export type ActionMenuProps = {
  items: ActionMenuItem[];
  /** Nome do botão que abre o menu. Diga o registro: "Mais ações do pedido PED-0042". */
  label?: string;
  /** Botão próprio para abrir o menu. Padrão: IconButton com reticências. */
  trigger?: React.ReactElement;
  size?: ButtonSize;
  align?: "start" | "end";
  /** Texto acima das opções, separado delas (adaptação do CRM, ADR 0005): "Exportar 120 clientes do filtro". */
  header?: React.ReactNode;
  /** Largura do menu (CSS). Padrão: a do conteúdo, no mínimo 12rem. Menus com descrição usam "18rem". */
  width?: string;
};

/**
 * Menu com ações sobre um registro, atrás de um botão ("Mais ações"). Teclado: setas navegam,
 * Enter executa, Esc fecha e devolve o foco ao botão, digitar pula para a ação.
 * Adaptação do CRM (ADR 0005): o menu abre e fecha com Framer Motion.
 */
export function ActionMenu({ items, label = "Mais ações", trigger, size = "md", align = "end", header, width }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>{trigger ?? <IconButton icon="ellipsis-vertical" label={label} size={size} />}</DropdownMenu.Trigger>
      <AnimatePresence>
        {open && (
          <DropdownMenu.Portal forceMount>
            <DropdownMenu.Content forceMount asChild align={align} sideOffset={4} collisionPadding={8}>
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } }}
                exit={{ opacity: 0, transition: { duration: 0.1, ease: [0.4, 0, 1, 1] } }}
                style={width ? { width } : undefined}
                className="z-popover max-w-[calc(100vw-1rem)] min-w-[12rem] rounded-md border border-default bg-surface-overlay p-050 shadow-overlay"
              >
                {header && (
                  <>
                    <DropdownMenu.Label className="px-100 py-075 text-body-small text-subtlest">{header}</DropdownMenu.Label>
                    <DropdownMenu.Separator className="my-050 h-px bg-neutral" />
                  </>
                )}
                {items.map((item, i) =>
                  "type" in item ? (
                    <DropdownMenu.Separator key={`sep-${i}`} className="my-050 h-px bg-neutral" />
                  ) : (
                    <DropdownMenu.Item
                      key={item.label}
                      disabled={item.disabled}
                      onSelect={item.onSelect}
                      className={cn(
                        "flex cursor-pointer gap-100 rounded-100 px-100 py-075 text-body outline-none select-none",
                        item.description ? "items-start" : "items-center",
                        "data-highlighted:bg-neutral-subtle-hovered data-disabled:cursor-not-allowed data-disabled:opacity-50",
                        item.isDanger ? "text-danger" : "text-default",
                      )}
                    >
                      {item.icon && (
                        <AnyIcon
                          icon={item.icon}
                          size="sm"
                          className={cn(
                            item.description && "mt-025",
                            !item.disabled && (item.isDanger ? "text-icon-danger" : item.description ? "text-icon-brand" : "text-icon-subtle"),
                          )}
                        />
                      )}
                      {item.description ? (
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">{item.label}</span>
                          <span className="text-body-small text-subtlest">{item.description}</span>
                        </span>
                      ) : (
                        item.label
                      )}
                    </DropdownMenu.Item>
                  ),
                )}
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        )}
      </AnimatePresence>
    </DropdownMenu.Root>
  );
}
