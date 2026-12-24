import { expect, it } from 'vitest'
import { leExtrato, leLista } from '../src/ler/texto'
import { casa } from '../src/motor/casa'

// O mesmo exemplo do README, para ele nunca ficar errado.
it('funciona dentro do sistema de uma empresa', () => {
  const extrato = leExtrato('04/01/2027 Pix recebido Larissa Moura 150,00\n07/01/2027 Pix recebido Maria Aparecida Nogueira 150,00')
  const lista = leLista('Larissa Moura 150,00\nTiago Nogueira 150,00\nCaio Bastos 150,00', extrato)
  const { pagos, duvidas, faltam } = casa(extrato, lista)

  expect(pagos.map((p) => p.cobranca.nome)).toEqual(['Larissa Moura'])
  expect(duvidas[0].pagador).toMatch(/maria aparecida nogueira/i)
  expect(duvidas[0].opcoes[0].cobrancas[0].nome).toBe('Tiago Nogueira')
  expect(faltam.map((f) => f.nome)).toContain('Caio Bastos')
})
