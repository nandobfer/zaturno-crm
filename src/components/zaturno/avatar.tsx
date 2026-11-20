"use client";

import { Avatar as AvatarPrimitive } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";

export type AvatarSize = "sm" | "md" | "lg" | "xl";

const sizeClasses: Record<AvatarSize, string> = {
  sm: "size-300 text-body-small", // 24px: listas densas, grupos
  md: "size-400 text-body-small", // 32px: padrão (barra superior, tabelas)
  lg: "size-500 text-body", // 40px: listas, comentários
  xl: "size-800 text-heading-medium", // 64px: perfil
};

/* Cores de categoria (accent): fixas por pessoa, com texto inverso (4,5:1 garantido pelo token bolder). */
const colors = [
  "bg-accent-blue-bolder",
  "bg-accent-teal-bolder",
  "bg-accent-green-bolder",
  "bg-accent-purple-bolder",
  "bg-accent-magenta-bolder",
  "bg-accent-orange-bolder",
  "bg-accent-lime-bolder",
  "bg-accent-yellow-bolder",
];

/** Mesma pessoa, mesma cor, em qualquer tela. */
function colorFor(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length]!;
}

/** "Ana Souza Lima" → "AL"; "Ana" → "A". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts.at(-1)!.charAt(0) : "";
  return (first + last).toUpperCase();
}

export type AvatarProps = {
  /** Nome da pessoa (ou da empresa), obrigatório: gera as iniciais, a cor e o nome acessível. */
  name: string;
  /** Foto. Se não carregar, aparecem as iniciais. */
  src?: string;
  size?: AvatarSize;
  /** Quadrado com cantos arredondados, para empresas e filiais. */
  shape?: "circle" | "square";
  /** O nome já aparece ao lado: o avatar fica decorativo para o leitor de tela. */
  isDecorative?: boolean;
  className?: string;
};

/** Representa uma pessoa ou empresa: foto ou iniciais, com cor fixa por nome. */
export function Avatar({ name, src, size = "md", shape = "circle", isDecorative, className }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      role={isDecorative ? undefined : "img"}
      aria-label={isDecorative ? undefined : name}
      aria-hidden={isDecorative || undefined}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold text-inverse select-none",
        shape === "circle" ? "rounded-circle" : "rounded-200",
        sizeClasses[size],
        colorFor(name),
        className,
      )}
    >
      {src && <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" />}
      {/* Sem foto, as iniciais vêm já no HTML do servidor; o Fallback do Radix só aparece após hidratar. */}
      {src ? <AvatarPrimitive.Fallback delayMs={300}>{initials(name)}</AvatarPrimitive.Fallback> : <span>{initials(name)}</span>}
    </AvatarPrimitive.Root>
  );
}

export type AvatarGroupProps = {
  people: { name: string; src?: string }[];
  /** Quantos aparecem antes do "+N". */
  max?: number;
  size?: AvatarSize;
  className?: string;
};

/** Vários avatares sobrepostos, com "+N" para o resto. O leitor de tela ouve a lista de nomes. */
export function AvatarGroup({ people, max = 4, size = "md", className }: AvatarGroupProps) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const names = people.map((p) => p.name);
  const label = names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} e mais ${rest}`;
  return (
    <span role="img" aria-label={label} className={cn("inline-flex items-center", className)}>
      {/* Cada avatar fica por cima do seguinte, para as iniciais não serem cobertas. */}
      {shown.map((p, i) => (
        <span key={p.name} className="relative -ml-050 inline-flex rounded-circle ring-2 ring-[var(--sp-elevation-surface)] first:ml-0" style={{ zIndex: shown.length - i }}>
          <Avatar name={p.name} src={p.src} size={size} isDecorative />
        </span>
      ))}
      {rest > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "-ml-050 inline-flex shrink-0 items-center justify-center rounded-circle bg-neutral font-semibold text-subtle ring-2 ring-[var(--sp-elevation-surface)]",
            sizeClasses[size],
          )}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
