"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";
import { IconButton } from "./button";
import { Label, type FieldSize } from "./field";
import { Spinner } from "./spinner";
import { fieldBoxVariants } from "./text-field";

const iconSize: Record<FieldSize, IconSize> = { sm: "sm", md: "sm", lg: "md" };

export type SearchProps = Omit<React.ComponentProps<"input">, "size" | "value" | "defaultValue" | "onChange" | "type"> & {
  /** Nome da busca, como "Buscar pedidos". Fica escondido por padrão: a lupa e o texto de exemplo já explicam. */
  label?: string;
  isLabelHidden?: boolean;
  value?: string;
  defaultValue?: string;
  /** A cada tecla. */
  onValueChange?: (value: string) => void;
  /**
   * Quando buscar: ao apertar Enter, ao limpar e, com debounceMs, depois de uma pausa na digitação.
   */
  onSearch?: (value: string) => void;
  /** Busca enquanto digita, depois desta pausa (ms). Sem ela, só no Enter. */
  debounceMs?: number;
  isLoading?: boolean;
  /** Resultado anunciado ao leitor de tela quando muda, como "12 pedidos encontrados". */
  resultsText?: string;
  size?: FieldSize;
  clearLabel?: string;
  className?: string;
};

/** Campo de busca: lupa, botão de limpar, Enter busca e Esc limpa. */
export function Search({
  label = "Buscar",
  isLabelHidden = true,
  value,
  defaultValue = "",
  onValueChange,
  onSearch,
  debounceMs,
  isLoading,
  resultsText,
  size = "md",
  clearLabel = "Limpar busca",
  id,
  className,
  onKeyDown,
  ...props
}: SearchProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const glyph = iconSize[size];

  // Busca depois da pausa na digitação. O último onSearch fica numa ref para não reiniciar a espera a cada render.
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  });
  const typed = useRef(false);
  useEffect(() => {
    if (debounceMs === undefined || !typed.current) return;
    const timer = setTimeout(() => onSearchRef.current?.(current), debounceMs);
    return () => clearTimeout(timer);
  }, [current, debounceMs]);

  const change = (next: string) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };

  const clear = () => {
    typed.current = false;
    change("");
    onSearch?.("");
    inputRef.current?.focus();
  };

  return (
    <div role="search" className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={inputId} isHidden={isLabelHidden}>
        {label}
      </Label>
      <div className={cn(fieldBoxVariants({ size }), "pr-025")}>
        <Icon name="search" size={glyph} className="text-icon-subtle" />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={current}
          aria-busy={isLoading || undefined}
          onChange={(event) => {
            typed.current = true;
            change(event.target.value);
          }}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            if (event.defaultPrevented) return;
            if (event.key === "Enter") {
              event.preventDefault();
              onSearch?.(current);
            }
            // Esc limpa só quando há texto; vazio, deixa o Esc seguir (fechar um Drawer, por exemplo).
            if (event.key === "Escape" && current) {
              event.preventDefault();
              event.stopPropagation();
              clear();
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed [&::-webkit-search-cancel-button]:appearance-none"
          {...props}
        />
        {isLoading && <Spinner size={glyph} className="text-icon-subtle" />}
        {current && !props.disabled && (
          <IconButton icon="x" label={clearLabel} appearance="subtle" size="sm" onClick={clear} />
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {resultsText}
      </p>
    </div>
  );
}
