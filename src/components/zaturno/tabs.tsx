"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { AnyIcon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { Badge } from "./badge";

export type TabItem = {
  value: string;
  label: string;
  /** Ícone do registro ou, enquanto as telas não migram os ícones (#191), um componente do lucide. */
  icon?: IconName | LucideIcon;
  /** Contador ao lado do rótulo. */
  count?: number;
  disabled?: boolean;
  /** Dica nativa da aba, ex.: por que ela está desabilitada ("Salve o produto para…"). */
  title?: string;
  /** A aba tem campo com erro (formulário em abas): ponto vermelho ao lado do nome. Adaptação do CRM. */
  hasError?: boolean;
  /** Conteúdo do painel. Sem ele, as abas só controlam o valor (o conteúdo vem em `TabsPanel`, como filho). */
  content?: React.ReactNode;
  /** Identificador do elemento destacável pelos guias (`data-guide`, ZC-24). Adaptação do CRM. */
  guide?: string;
};

export type TabsProps = {
  /** Nome do grupo de abas, para leitor de tela: "Detalhes do pedido". */
  label: string;
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** manual: setas só movem o foco; a aba troca com Enter ou Espaço (abas com confirmação de descarte). */
  activationMode?: "automatic" | "manual";
  size?: "md" | "lg";
  /** Abas dividem a largura toda em partes iguais (formulário em abas num modal). */
  fullWidth?: boolean;
  className?: string;
  /** Classes em volta da lista de abas (ex.: `shrink-0 px-6` num modal com o meio rolando). */
  listClassName?: string;
  /** Painéis (`TabsPanel`), quando o conteúdo não vem nos itens. */
  children?: React.ReactNode;
  /** Identificador destacável da lista de abas inteira (`data-guide`, ZC-24). */
  listGuide?: string;
};

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } };

/** Degradê nas bordas quando as abas não cabem, e a aba ativa rolando até ficar visível. */
function useScrollEdges(active: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const start = node.scrollLeft > 1;
    const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setEdges((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    measure();
    node.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    return () => {
      node.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [measure]);

  useEffect(() => {
    const selected = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }, [active, reduceMotion]);

  return { ref, edges };
}

function ErrorDot({ hasError, describedById }: { hasError?: boolean; describedById: string }) {
  return (
    <>
      <AnimatePresence initial={false}>
        {hasError && (
          <motion.span
            key="erro"
            aria-hidden
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0 }}
            transition={{ duration: 0.15 }}
            className="inline-flex size-1.5 shrink-0 rounded-circle bg-danger-bold"
          />
        )}
      </AnimatePresence>
      {hasError && (
        <span id={describedById} hidden>
          Com erro
        </span>
      )}
    </>
  );
}

/**
 * Abas alternam entre visões do mesmo contexto, sem sair da página.
 * Teclado: setas movem entre abas (e já mostram o painel), Home e End vão à primeira e à última.
 * Adaptações do CRM: controle segmentado (a aba ativa é preenchida com a cor da
 * empresa sobre o trilho cinza, como as abas de antes da migração; o DS usa texto e traço na cor da marca), ponto vermelho na aba com erro ("Com erro" para o leitor de tela), uma linha só com rolagem e
 * degradê nas bordas quando não cabem.
 */
export function Tabs({
  label,
  items,
  value,
  defaultValue,
  onValueChange,
  activationMode,
  size = "md",
  fullWidth,
  className,
  listClassName,
  children,
  listGuide,
}: TabsProps) {
  const baseId = useId();
  const [inner, setInner] = useState(defaultValue ?? items.find((i) => !i.disabled)?.value);
  const current = value ?? inner;
  const { ref, edges } = useScrollEdges(current);

  return (
    <TabsPrimitive.Root
      value={current}
      onValueChange={(next) => {
        setInner(next);
        onValueChange?.(next);
      }}
      activationMode={activationMode}
      className={cn("flex flex-col", className)}
    >
      <div className={cn("relative min-w-0", listClassName)}>
        <TabsPrimitive.List
          ref={ref}
          aria-label={label}
          data-guide={listGuide}
          className={cn(
            "w-full gap-050 overflow-x-auto overscroll-x-contain rounded-300 bg-neutral p-050",
            fullWidth ? "grid auto-cols-fr grid-flow-col" : "flex justify-start",
          )}
        >
          {items.map((item) => {
            const errorId = `${baseId}-${item.value}-erro`;
            return (
              <TabsPrimitive.Trigger
                key={item.value}
                value={item.value}
                disabled={item.disabled}
                title={item.title}
                data-guide={item.guide}
                data-invalid-tab={item.hasError ? "true" : undefined}
                aria-describedby={item.hasError ? errorId : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center justify-center gap-075 rounded-md font-medium whitespace-nowrap text-subtle",
                  "transition-colors duration-fast ease-standard",
                  size === "md" ? "h-8 px-150 text-body" : "h-9 px-200 text-body-large",
                  "data-[state=inactive]:not-disabled:hover:text-default",
                  "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
                  "data-[state=active]:bg-brand-bold data-[state=active]:text-inverse data-[state=active]:shadow-sm",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                )}
              >
                {item.icon && <AnyIcon icon={item.icon} size="sm" />}
                {item.label}
                {item.count !== undefined && <Badge count={item.count} />}
                <ErrorDot hasError={item.hasError} describedById={errorId} />
              </TabsPrimitive.Trigger>
            );
          })}
        </TabsPrimitive.List>
        <AnimatePresence initial={false}>
          {edges.start && (
            <motion.span key="start" {...fade} aria-hidden data-edge="start" className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-300 bg-gradient-to-r from-[var(--sp-background-neutral)] to-transparent" />
          )}
          {edges.end && (
            <motion.span key="end" {...fade} aria-hidden data-edge="end" className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-300 bg-gradient-to-l from-[var(--sp-background-neutral)] to-transparent" />
          )}
        </AnimatePresence>
      </div>
      {items.map(
        (item) =>
          item.content !== undefined && (
            <TabsPrimitive.Content key={item.value} value={item.value} className="pt-300 outline-none focus-visible:outline-2">
              {item.content}
            </TabsPrimitive.Content>
          ),
      )}
      {children}
    </TabsPrimitive.Root>
  );
}

export type TabsPanelProps = Omit<React.ComponentProps<typeof TabsPrimitive.Content>, "value"> & {
  value: string;
};

/**
 * Painel de uma aba, quando o conteúdo fica fora dos itens (filho de `Tabs`). Com `forceMount`, fica montado fora da
 * aba ativa (para preservar o estado ou animar com Framer Motion): esconda-o com `hidden` quando não for a ativa.
 */
export function TabsPanel({ className, ...props }: TabsPanelProps) {
  return <TabsPrimitive.Content className={cn("outline-none focus-visible:outline-2", className)} {...props} />;
}
