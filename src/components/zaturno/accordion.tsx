"use client";

import { Accordion as AccordionPrimitive, Collapsible } from "radix-ui";
import { Icon } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";

export type AccordionItem = {
  value: string;
  title: string;
  /** Linha de apoio ao lado do título: quantidade, status. */
  meta?: React.ReactNode;
  content: React.ReactNode;
  disabled?: boolean;
};

type AccordionBase = {
  items: AccordionItem[];
  /** Nível dos títulos, para seguir a ordem da página. */
  headingLevel?: 2 | 3 | 4;
  className?: string;
};

export type AccordionProps = AccordionBase &
  (
    | { type?: "single"; defaultValue?: string; value?: string; onValueChange?: (value: string) => void }
    | { type: "multiple"; defaultValue?: string[]; value?: string[]; onValueChange?: (value: string[]) => void }
  );

const contentAnimation =
  "overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up data-[state=open]:duration-medium data-[state=closed]:duration-fast";

/**
 * Seções que abrem e fecham, para conteúdo longo que a pessoa consulta por partes (perguntas frequentes,
 * detalhes de um contrato). Teclado: setas movem entre os títulos, Home e End vão ao primeiro e ao último.
 */
export function Accordion({ items, headingLevel = 3, className, ...props }: AccordionProps) {
  const Heading = `h${headingLevel}` as const;
  const root =
    props.type === "multiple"
      ? { type: "multiple" as const, defaultValue: props.defaultValue, value: props.value, onValueChange: props.onValueChange }
      : { type: "single" as const, collapsible: true, defaultValue: props.defaultValue, value: props.value, onValueChange: props.onValueChange };
  return (
    <AccordionPrimitive.Root {...root} className={cn("flex flex-col rounded-300 border border-default bg-surface-raised", className)}>
      {items.map((item) => (
        <AccordionPrimitive.Item key={item.value} value={item.value} disabled={item.disabled} className="border-b border-default last:border-b-0">
          <AccordionPrimitive.Header asChild>
            <Heading className="flex">
            <AccordionPrimitive.Trigger
              className={cn(
                "group flex w-full items-center gap-150 px-250 py-200 text-start text-heading-xsmall text-default",
                "transition-colors duration-fast ease-standard not-disabled:hover:bg-neutral-subtle-hovered",
                "disabled:cursor-not-allowed disabled:text-disabled",
              )}
            >
              <span className="min-w-0 flex-1">{item.title}</span>
              {item.meta && <span className="text-body text-subtlest">{item.meta}</span>}
              <Icon name="chevron-down" size="sm" className="text-icon-subtle transition-transform duration-fast ease-standard group-data-[state=open]:rotate-180" />
            </AccordionPrimitive.Trigger>
            </Heading>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className={contentAnimation}>
            <div className="px-250 pb-250 text-body">{item.content}</div>
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}

export type CollapseProps = {
  /** Texto do botão quando fechado: "Mostrar detalhes". */
  label: string;
  /** Texto do botão quando aberto. Padrão: "Mostrar menos". */
  openLabel?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/** Um bloco que abre e fecha por um botão: detalhes opcionais, texto longo, filtros avançados. */
export function Collapse({ label, openLabel = "Mostrar menos", children, defaultOpen, open, onOpenChange, className }: CollapseProps) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} open={open} onOpenChange={onOpenChange} className={cn("flex flex-col gap-100", className)}>
      <Collapsible.Trigger className="group -mx-050 inline-flex items-center gap-050 self-start rounded-100 px-050 text-body font-medium text-link hover:underline">
        <span className="group-data-[state=open]:hidden">{label}</span>
        <span className="hidden group-data-[state=open]:inline">{openLabel}</span>
        <Icon name="chevron-down" size="sm" className="transition-transform duration-fast ease-standard group-data-[state=open]:rotate-180" />
      </Collapsible.Trigger>
      <Collapsible.Content className="overflow-hidden data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up data-[state=open]:duration-medium data-[state=closed]:duration-fast">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
