import { dia, emDiaMes, partes } from './ler/data'
import type { Cobranca, Lancamento } from './tipos'

const numero = (v: number) => (v / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })

/** A planilha vira texto simples, que a pessoa consegue corrigir na própria página. */
export const emTexto = (lista: Cobranca[]) =>
  lista
    .map((c) => {
      const p = c.vence === null ? null : partes(c.vence)
      return [c.nome, numero(c.valor), p && `${emDiaMes(c.vence!)}/${p.ano}`, c.documento].filter(Boolean).join(' ')
    })
    .join('\n')

/**
 * A lista guardada é do mês passado e o extrato é de agora. Se nenhum vencimento cai perto do extrato,
 * todos passam para o mesmo dia do mês em que o extrato termina.
 */
export function acertaMes(lista: Cobranca[], extrato: Lancamento[]): Cobranca[] {
  const dias = extrato.map((l) => l.dia).filter((d): d is number => d !== null)
  const comData = lista.filter((c) => c.vence !== null)
  if (!dias.length || !comData.length) return lista
  const [inicio, fim] = [Math.min(...dias), Math.max(...dias)]
  if (comData.some((c) => c.vence! >= inicio - 20 && c.vence! <= fim + 20)) return lista
  const { ano, mes } = partes(fim)
  return lista.map((c) => {
    if (c.vence === null) return c
    const d = partes(c.vence).dia
    return { ...c, vence: [d, 30, 29, 28].reduce<number | null>((a, x) => a ?? (x <= d ? dia(ano, mes, x) : null), null) }
  })
}

export function textoDeCobranca(faltam: Cobranca[]): string {
  const total = faltam.reduce((s, c) => s + c.valor, 0)
  const linhas = faltam.map((c) => `${c.nome}: R$ ${numero(c.valor)}${c.vence === null ? '' : `, vencimento ${emDiaMes(c.vence)}`}`)
  return ['Falta pagar:', ...linhas, `Total: R$ ${numero(total)}`].join('\n')
}

/** Nome que começa com =, + ou @ viraria fórmula ao abrir no Excel. */
const celula = (t: string) => `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`

export const emCsv = (linhas: string[][]) => '\ufeff' + linhas.map((l) => l.map(celula).join(';')).join('\r\n')

export { numero }
