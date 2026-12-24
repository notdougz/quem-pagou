import { expect, it } from 'vitest'
import { casa } from '../src/motor/casa'
import { comercio } from './gerador'

/**
 * 1.000 comércios inventados, com o Pix escrito do jeito de 7 bancos, parente que paga no lugar, nome cortado,
 * homônimo, pagamento pela metade, atrasado, devolvido e do mês anterior.
 */
it('em 1.000 comércios sorteados, quase nunca dá baixa em quem não pagou', { timeout: 60_000 }, () => {
  let cobrancas = 0
  let baixas = 0
  let naoPagou = 0
  let pagaram = 0
  let sozinho = 0
  let perdidos = 0
  let sugestoes = 0
  let acertos = 0
  for (let semente = 1; semente <= 1000; semente++) {
    const c = comercio(semente)
    const r = casa(c.extrato, c.lista)
    const comBaixa = new Set(r.pagos.map((p) => p.cobranca.id))
    cobrancas += c.lista.length
    baixas += comBaixa.size
    for (const [id, quem] of c.verdade) {
      if (!quem.length) {
        if (comBaixa.has(id)) naoPagou++
        continue
      }
      pagaram++
      if (comBaixa.has(id)) sozinho++
      else if (!r.duvidas.some((d) => d.opcoes.some((o) => o.cobrancas.some((x) => x.id === id)))) perdidos++
    }
    for (const d of r.duvidas) {
      const dono = c.dono.get(d.lancamento.id)!
      if (!dono.length) continue
      sugestoes++
      if (d.opcoes[0].cobrancas.some((x) => dono.includes(x.id))) acertos++
    }
    // Cada cobrança está em um lugar só.
    expect(comBaixa.size + r.faltam.length).toBe(c.lista.length)
  }
  console.info({ cobrancas, baixas, naoPagou, pagaram, sozinho, perdidos, sugestoes, acertos })
  expect(naoPagou / baixas).toBeLessThan(0.002)
  expect(sozinho / pagaram).toBeGreaterThan(0.6)
  expect(perdidos / pagaram).toBeLessThan(0.001)
  expect(acertos / sugestoes).toBeGreaterThan(0.78)
})
