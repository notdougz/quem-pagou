import type { Centavos } from '../tipos'

/**
 * Entende "R$ 1.234,56", "1234.56", "-150,00", "150,00 D", "(80,00)" e "1.200".
 * Devolve null quando o texto não é só um valor.
 */
export function leDinheiro(bruto: string): Centavos | null {
  let t = bruto.replace(/[\s\u00a0\u202f]/g, '').replace(/[−–]/g, '-')
  if (!t || t.length > 24) return null
  let sinal = 1
  if (/^\(.*\)$/.test(t)) {
    sinal = -1
    t = t.slice(1, -1)
  }
  t = t.replace(/r\$|brl/i, '')
  const letra = t.match(/[dc]$/i)
  if (letra) {
    if (letra[0].toLowerCase() === 'd') sinal = -1
    t = t.slice(0, -1)
  }
  const menos = t.match(/^[+-]|[+-]$/)
  if (menos) {
    if (menos[0] === '-') sinal = -1
    t = t.replace(menos[0], '')
  }
  if (!/^\d[\d.,]*$/.test(t)) return null

  const ultimo = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'))
  let inteiro = t
  let centavos = ''
  if (ultimo >= 0) {
    const depois = t.length - ultimo - 1
    const separadores = t.replace(/\d/g, '')
    const misturado = new Set(separadores).size > 1
    // "1.200" é mil e duzentos; "1.20" é um e vinte.
    if (depois <= 2 && (separadores.length === 1 || misturado)) {
      inteiro = t.slice(0, ultimo)
      centavos = t.slice(ultimo + 1)
    } else if (depois !== 3 && !misturado) {
      // OFX de alguns bancos traz "150.0000"
      if (separadores.length !== 1) return null
      inteiro = t.slice(0, ultimo)
      centavos = t.slice(ultimo + 1, ultimo + 3)
    }
  }
  if (/[.,]/.test(inteiro) && !/^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(inteiro)) return null
  const reais = inteiro.replace(/[.,]/g, '')
  if (!reais && !centavos) return null
  if (reais.length > 11) return null
  const total = Number(reais || '0') * 100 + Number(centavos.padEnd(2, '0') || '0')
  return total === 0 ? 0 : sinal * total
}

const formato = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** O espaço entre R$ e o número não quebra a linha. */
export const emReais = (v: Centavos) => formato.format(v / 100)
