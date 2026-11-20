"use client";

import { useId, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Popover } from "radix-ui";
import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import { normalizeSearch as normalize } from "@/lib/zaturno/search";
import { cn } from "@/lib/zaturno/utils";
import { ErrorMessage, HelperMessage, Label, type FieldSize } from "./field";
import { Spinner } from "./spinner";
import { fieldBoxVariants } from "./text-field";

export type ComboboxOption = { value: string; label: string; description?: string; disabled?: boolean };

/** Acima disso, a lista pede para refinar a busca (listas enormes travariam a tela). */
const MAX_RESULTS = 100;

const iconSize: Record<FieldSize, IconSize> = { sm: "sm", md: "sm", lg: "md" };

type SharedProps = {
  /** Rótulo, obrigatório. */
  label: string;
  isLabelHidden?: boolean;
  options: ComboboxOption[];
  placeholder?: string;
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  size?: FieldSize;
  /** Busca no servidor: a cada digitação, recebe o texto; a lista mostra as options recebidas, sem filtrar. */
  onSearchChange?: (query: string) => void;
  /** Resultados chegando (busca no servidor). */
  isLoading?: boolean;
  emptyText?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
};

export type ComboboxProps = SharedProps & {
  value?: string;
  onValueChange?: (value: string | undefined) => void;
  /** Mostra o botão de limpar a escolha. */
  isClearable?: boolean;
};

export type MultiSelectProps = SharedProps & {
  value: string[];
  onValueChange: (value: string[]) => void;
};

function useFiltered(options: ComboboxOption[], query: string, external: boolean) {
  return useMemo(() => {
    const q = normalize(query.trim());
    const matches =
      external || !q
        ? options
        : options.filter((o) => normalize(o.label).includes(q) || (o.description && normalize(o.description).includes(q)));
    return { shown: matches.slice(0, MAX_RESULTS), total: matches.length };
  }, [options, query, external]);
}

/** Próxima opção habilitada na direção indicada, circulando. */
function step(options: ComboboxOption[], from: number, dir: 1 | -1) {
  if (!options.some((o) => !o.disabled)) return -1;
  let i = from;
  do i = (i + dir + options.length) % options.length;
  while (options[i]!.disabled);
  return i;
}

type ListProps = {
  id: string;
  options: ComboboxOption[];
  total: number;
  active: number;
  isSelected: (value: string) => boolean;
  onPick: (option: ComboboxOption) => void;
  onHover: (index: number) => void;
  isLoading?: boolean;
  emptyText: string;
  multiple?: boolean;
};

function List({ id, options, total, active, isSelected, onPick, onHover, isLoading, emptyText, multiple }: ListProps) {
  return (
    <>
      <ul id={id} role="listbox" aria-multiselectable={multiple || undefined} className="max-h-[18rem] overflow-y-auto p-050">
        {options.map((o, i) => {
          const selected = isSelected(o.value);
          return (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={selected}
              aria-disabled={o.disabled || undefined}
              data-active={i === active || undefined}
              // Sem isso, o clique tiraria o foco do campo antes de escolher.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => !o.disabled && onPick(o)}
              onMouseMove={() => i !== active && onHover(i)}
              className={cn(
                "flex cursor-pointer items-start gap-100 rounded-100 px-100 py-075 text-body text-default select-none",
                "data-active:bg-neutral-subtle-hovered aria-disabled:cursor-not-allowed aria-disabled:text-disabled",
                !multiple && selected && "text-brand",
              )}
            >
              {multiple && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-025 inline-flex size-icon-sm shrink-0 items-center justify-center rounded-050 border text-inverse",
                    selected ? "border-brand bg-brand-bold" : "border-input bg-surface-raised",
                  )}
                >
                  {selected && <Icon name="check" size="sm" strokeWidth={3} />}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{o.label}</span>
                {o.description && <span className="truncate text-body-small text-subtlest">{o.description}</span>}
              </span>
              {!multiple && selected && <Icon name="check" size="sm" className="mt-025" />}
            </li>
          );
        })}
      </ul>
      <p role="status" className={cn("px-150 text-body text-subtle", (isLoading || options.length === 0 || total > options.length) && "py-150")}>
        {isLoading
          ? "Buscando…"
          : options.length === 0
            ? emptyText
            : total > options.length
              ? `Mostrando ${options.length} de ${total}. Refine a busca para ver outros.`
              : ""}
      </p>
    </>
  );
}

const popoverClasses = cn(
  "z-popover w-(--radix-popper-anchor-width) overflow-hidden rounded-md border border-default bg-surface-overlay shadow-overlay",
);

/** Adaptação do CRM (ADR 0005): a lista abre e fecha com Framer Motion. */
const listMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } },
  exit: { opacity: 0, transition: { duration: 0.1, ease: [0.4, 0, 1, 1] } },
} as const;

/** Liga rótulo, orientação e erro ao campo. */
function useFieldIds(id: string | undefined, helperText: unknown, error: unknown) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const ids = { list: `${inputId}-list`, helper: `${inputId}-helper`, error: `${inputId}-error` };
  const describedBy = [helperText && ids.helper, error && ids.error].filter(Boolean).join(" ") || undefined;
  return { inputId, ids, describedBy };
}

/**
 * Seleção com busca: uma opção de uma lista longa (produtores, cidades), filtrando enquanto digita.
 * Teclado: setas navegam, Enter escolhe, Esc fecha a lista e desfaz a busca.
 */
export function Combobox({
  label,
  isLabelHidden,
  options,
  value,
  onValueChange,
  isClearable,
  placeholder = "Buscar",
  helperText,
  error,
  size = "md",
  onSearchChange,
  isLoading,
  emptyText = "Nenhum resultado encontrado.",
  required,
  disabled,
  id,
  className,
}: ComboboxProps) {
  const { inputId, ids, describedBy } = useFieldIds(id, helperText, error);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  // Guarda o rótulo escolhido, para quando a busca no servidor troca as options.
  const [pickedLabel, setPickedLabel] = useState<string>();
  const selected = options.find((o) => o.value === value);
  const selectedLabel = value ? (selected?.label ?? pickedLabel ?? "") : "";
  const { shown, total } = useFiltered(options, query ?? "", Boolean(onSearchChange));
  const glyph = iconSize[size];

  function openList() {
    if (disabled) return;
    setOpen(true);
    setActive(Math.max(0, shown.findIndex((o) => o.value === value)));
  }

  function close() {
    setOpen(false);
    setQuery(null);
    setActive(-1);
  }

  function pick(option: ComboboxOption) {
    setPickedLabel(option.label);
    onValueChange?.(option.value);
    close();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return openList();
      setActive((a) => step(shown, a < 0 ? (event.key === "ArrowDown" ? -1 : 0) : a, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = shown[active];
      if (option && !option.disabled) pick(option);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      close();
    }
  }

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={inputId} isRequired={required} isHidden={isLabelHidden}>
        {label}
      </Label>
      <Popover.Root open={open} onOpenChange={(next) => (next ? openList() : close())}>
        <Popover.Anchor asChild>
          <div className={fieldBoxVariants({ size })} data-invalid={error ? true : undefined}>
            <Icon name="search" size={glyph} className="text-icon-subtle" />
            <input
              id={inputId}
              role="combobox"
              aria-expanded={open}
              aria-controls={ids.list}
              aria-autocomplete="list"
              aria-activedescendant={open && active >= 0 && shown[active] ? `${ids.list}-${active}` : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              aria-busy={isLoading || undefined}
              autoComplete="off"
              required={required}
              disabled={disabled}
              placeholder={placeholder}
              value={query ?? selectedLabel}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setActive(0);
                onSearchChange?.(e.target.value);
              }}
              onClick={() => !open && openList()}
              onKeyDown={onKeyDown}
              onBlur={close}
              className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed"
            />
            {isLoading && <Spinner size={glyph} label="" className="text-icon-subtle" />}
            {isClearable && value && !disabled && (
              <button
                type="button"
                aria-label={`Limpar ${label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onValueChange?.(undefined)}
                className="inline-flex rounded-100 text-icon-subtle hover:text-icon"
              >
                <Icon name="x" size={glyph} />
              </button>
            )}
          </div>
        </Popover.Anchor>
        <AnimatePresence>
          {open && (
        <Popover.Portal forceMount>
          <Popover.Content
            forceMount
            asChild
            // Lista de opções, não um diálogo: o foco fica no campo.
            role="presentation"
            align="start"
            sideOffset={4}
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onInteractOutside={(e) => {
              if (document.getElementById(inputId)?.parentElement?.contains(e.target as Node)) e.preventDefault();
            }}
          >
            <motion.div {...listMotion} className={popoverClasses}>
            <List
              id={ids.list}
              options={shown}
              total={total}
              active={active}
              isSelected={(v) => v === value}
              onPick={pick}
              onHover={setActive}
              isLoading={isLoading}
              emptyText={emptyText}
            />
            </motion.div>
          </Popover.Content>
        </Popover.Portal>
          )}
        </AnimatePresence>
      </Popover.Root>
      {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
      {error && <ErrorMessage id={ids.error}>{error}</ErrorMessage>}
    </div>
  );
}

/**
 * Seleção múltipla com busca: várias opções de uma lista (filiais, produtos). As escolhas aparecem como etiquetas
 * removíveis dentro do campo. Teclado: setas navegam, Enter marca e desmarca, Backspace no campo vazio remove a última.
 */
export function MultiSelect({
  label,
  isLabelHidden,
  options,
  value,
  onValueChange,
  placeholder = "Buscar",
  helperText,
  error,
  size = "md",
  onSearchChange,
  isLoading,
  emptyText = "Nenhum resultado encontrado.",
  required,
  disabled,
  id,
  className,
}: MultiSelectProps) {
  const { inputId, ids, describedBy } = useFieldIds(id, helperText, error);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const { shown, total } = useFiltered(options, query, Boolean(onSearchChange));
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? labels[v] ?? v;
  const glyph = iconSize[size];

  function toggle(option: ComboboxOption) {
    setLabels((l) => ({ ...l, [option.value]: option.label }));
    onValueChange(value.includes(option.value) ? value.filter((v) => v !== option.value) : [...value, option.value]);
    setQuery("");
  }

  function close() {
    setOpen(false);
    setQuery("");
    setActive(-1);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
        return;
      }
      setActive((a) => step(shown, a < 0 ? (event.key === "ArrowDown" ? -1 : 0) : a, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = shown[active];
      if (option && !option.disabled) toggle(option);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (event.key === "Backspace" && !query && value.length) {
      onValueChange(value.slice(0, -1));
    } else if (event.key === "Tab") {
      close();
    }
  }

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={inputId} isRequired={required} isHidden={isLabelHidden}>
        {label}
      </Label>
      <Popover.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <Popover.Anchor asChild>
          <div
            className={cn(fieldBoxVariants({ size }), "h-auto flex-wrap py-025", size === "sm" ? "min-h-300" : size === "md" ? "min-h-400" : "min-h-500")}
            data-invalid={error ? true : undefined}
          >
            {value.map((v) => (
              <span key={v} className="inline-flex h-250 max-w-full items-center gap-025 rounded-100 bg-neutral pr-025 pl-075 text-body-small text-default">
                <span className="truncate">{labelOf(v)}</span>
                <button
                  type="button"
                  aria-label={`Remover ${labelOf(v)}`}
                  disabled={disabled}
                  onClick={() => onValueChange(value.filter((x) => x !== v))}
                  className="inline-flex rounded-050 text-icon-subtle not-disabled:hover:bg-neutral-hovered not-disabled:hover:text-icon"
                >
                  <Icon name="x" size="sm" />
                </button>
              </span>
            ))}
            <input
              id={inputId}
              role="combobox"
              aria-expanded={open}
              aria-controls={ids.list}
              aria-autocomplete="list"
              aria-activedescendant={open && active >= 0 && shown[active] ? `${ids.list}-${active}` : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              aria-busy={isLoading || undefined}
              autoComplete="off"
              required={required && value.length === 0}
              disabled={disabled}
              placeholder={value.length ? "" : placeholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setActive(0);
                onSearchChange?.(e.target.value);
              }}
              onClick={() => {
                if (open) return;
                setOpen(true);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              onBlur={close}
              className="h-250 min-w-[6rem] flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed"
            />
            {isLoading && <Spinner size={glyph} label="" className="text-icon-subtle" />}
          </div>
        </Popover.Anchor>
        <AnimatePresence>
          {open && (
        <Popover.Portal forceMount>
          <Popover.Content
            forceMount
            asChild
            role="presentation"
            align="start"
            sideOffset={4}
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onInteractOutside={(e) => {
              if (document.getElementById(inputId)?.parentElement?.contains(e.target as Node)) e.preventDefault();
            }}
          >
            <motion.div {...listMotion} className={popoverClasses}>
            <List
              id={ids.list}
              options={shown}
              total={total}
              active={active}
              isSelected={(v) => value.includes(v)}
              onPick={toggle}
              onHover={setActive}
              isLoading={isLoading}
              emptyText={emptyText}
              multiple
            />
            </motion.div>
          </Popover.Content>
        </Popover.Portal>
          )}
        </AnimatePresence>
      </Popover.Root>
      {value.length > 0 && (
        <p className="sr-only" aria-live="polite">
          {value.length} {value.length === 1 ? "selecionado" : "selecionados"}
        </p>
      )}
      {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
      {error && <ErrorMessage id={ids.error}>{error}</ErrorMessage>}
    </div>
  );
}
