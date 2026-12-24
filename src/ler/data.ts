import type { Dia } from '../tipos'

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function dia(ano: number, mes: number, d: number): Dia | null {
  const t = Date.UTC(ano, mes - 1, d)
  const volta = new Date(t)
  if (volta.getUTCMonth() !== mes - 1 || volta.getUTCDate() !== d) return null
  return ano >= 2000 && ano <= 2100 ? t / 864e5 : null
}

export const partes = (d: Dia) => {
  const t = new Date(d * 864e5)
  return { ano: t.getUTCFullYear(), mes: t.getUTCMonth() + 1, dia: t.getUTCDate() }
}

export const emDiaMes = (d: Dia) => {
  const p = partes(d)
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}`
}

const PADROES: [RegExp, (m: RegExpMatchArray, ano: number) => Dia | null][] = [
  [/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/, (m) => dia(+m[1], +m[2], +m[3])],
  [/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)(?!\d)/, (m) => dia(+m[3], +m[2], +m[1])],
  [/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d\d)(?!\d)/, (m) => dia(2000 + +m[3], +m[2], +m[1])],
  [
    /(?<!\d)(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?(?:\s*(?:de\s+)?(20\d\d))?(?![a-z\d])/i,
    (m, ano) => dia(m[3] ? +m[3] : ano, MESES.indexOf(m[2].toLowerCase()) + 1, +m[1]),
  ],
  [/(?<![\d,.])(\d{1,2})\/(\d{1,2})(?![\d/])/, (m, ano) => dia(ano, +m[2], +m[1])],
]

export interface DataAchada {
  dia: Dia
  inicio: number
  fim: number
}

/** Procura a primeira data do texto. Sem ano escrito, usa `ano`. */
export function achaData(texto: string, ano: number): DataAchada | null {
  let melhor: DataAchada | null = null
  for (const [re, monta] of PADROES) {
    const m = texto.match(re)
    if (!m || m.index === undefined) continue
    const d = monta(m, ano)
    if (d === null) continue
    if (!melhor || m.index < melhor.inicio) melhor = { dia: d, inicio: m.index, fim: m.index + m[0].length }
  }
  return melhor
}

/** A célula inteira é uma data (com ou sem hora). */
export function leData(celula: string, ano: number): Dia | null {
  const t = celula.trim()
  if (!t || t.length > 32) return null
  const a = achaData(t, ano)
  if (!a || a.inicio > 5) return null
  return /^[\s,T-]*(\d{1,2}:\d{2}(:\d{2})?(\.\d+)?)?\s*(z|[+-]\d{2}:?\d{2})?$/i.test(t.slice(a.fim)) ? a.dia : null
}

export const hoje = () => {
  const d = new Date()
  return { dia: dia(d.getFullYear(), d.getMonth() + 1, d.getDate())!, ano: d.getFullYear() }
}
