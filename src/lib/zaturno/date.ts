/**
 * Datas sem fuso: o valor trafega como "AAAA-MM-DD" (ISO) e é tratado sempre na data local.
 * Assim, 12/10/2026 continua 12/10/2026 em qualquer fuso, sem voltar um dia.
 */

export type IsoDate = string;

export function toIso(date: Date): IsoDate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fromIso(iso: IsoDate | undefined): Date | undefined {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toIso(date) === iso ? date : undefined;
}

const displayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const longFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });

/** 12/10/2026 */
export const formatDate = (date: Date) => displayFormat.format(date);
/** segunda-feira, 12 de outubro de 2026 (para leitor de tela) */
export const formatLongDate = (date: Date) => longFormat.format(date);
/** Outubro de 2026 */
export function formatMonth(date: Date) {
  const text = monthFormat.format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Lê "12/10/2026", "12/10/26" ou "12102026". Devolve undefined se a data não existe. */
export function parseDisplayDate(text: string): Date | undefined {
  const digits = text.replace(/\D/g, "");
  let d: number, m: number, y: number;
  const parts = text.split(/[/.-]/).filter(Boolean);
  if (parts.length === 3) {
    [d, m, y] = parts.map(Number) as [number, number, number];
  } else if (digits.length === 8) {
    [d, m, y] = [Number(digits.slice(0, 2)), Number(digits.slice(2, 4)), Number(digits.slice(4))];
  } else {
    return undefined;
  }
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : undefined;
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Soma meses mantendo o dia quando possível (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(d: Date, n: number) {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
}
export const isSameDay = (a?: Date, b?: Date) => Boolean(a && b && toIso(a) === toIso(b));
export const compareDays = (a: Date, b: Date) => startOfDay(a).getTime() - startOfDay(b).getTime();

/** Semanas do mês para a grade: começa no domingo, sempre 6 linhas (a altura não pula entre meses). */
export function monthGrid(month: Date): Date[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -first.getDay());
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

/** Dias da semana, de domingo a sábado: nome curto e completo. */
export const weekdays = Array.from({ length: 7 }, (_, i) => {
  const date = new Date(2026, 0, 4 + i); // 04/01/2026 é domingo
  return {
    short: new Intl.DateTimeFormat("pt-BR", { weekday: "narrow" }).format(date).toUpperCase(),
    long: new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(date),
  };
});

/** Data e hora ISO sem fuso ("2026-10-12T14:30"), lida como horário local (continua 14:30 em qualquer fuso). */
export function fromIsoDateTime(value: string): Date {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0)) : new Date(value);
}
