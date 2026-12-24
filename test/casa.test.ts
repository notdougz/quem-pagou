import { describe, expect, it } from 'vitest'
import { dia } from '../src/ler/data'
import { casa, chaveDoNome, type Memoria, type Respostas } from '../src/motor/casa'
import { lePagador } from '../src/motor/memo'
import { compara, palavras } from '../src/motor/nomes'
import type { Cobranca, Lancamento } from '../src/tipos'

const extrato = (...l: [number, number, string][]): Lancamento[] => l.map(([d, v, texto], id) => ({ id, dia: dia(2026, 12, 1)! - 1 + d, valor: Math.round(v * 100), texto }))
const lista = (...l: [string, number, number?, string?][]): Cobranca[] =>
  l.map(([nome, v, d, documento], id) => ({ id, nome, valor: Math.round(v * 100), vence: d ? dia(2026, 12, d) : null, documento: documento ?? '' }))

/** Uma linha por cobrança, para o teste contar a história. */
const conta = (e: Lancamento[], l: Cobranca[], r?: Respostas, m?: Memoria) => {
  const x = casa(e, l, { respostas: r, memoria: m })
  const pagos = Object.fromEntries(x.pagos.map((p) => [p.cobranca.nome, p.porque || 'pagou']))
  const talvez = x.duvidas.map((d) => `${d.pagador}: ${d.opcoes[0].cobrancas.map((c) => c.nome).join(' + ')} (${d.opcoes[0].porque})`)
  return JSON.parse(JSON.stringify({ pagos, talvez, fora: x.fora.length, avisos: [...x.avisos.values()] }).replace(/\u00a0/g, ' '))
}

describe('nome do pagador em cada banco', () => {
  it.each([
    ['Transferência recebida pelo Pix - MARIA DE SOUZA - •••.456.789-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 1 Conta: 2-3', 'Maria Souza', '???456789??'],
    ['Pix recebido: "Cp :18236120-Maria de Souza"', 'Maria Souza', ''],
    ['PIX TRANSF MARIA S24/12', 'Maria S', ''],
    ['TRANSFERENCIA PIX REM: MARIA DE SOUZA 24/12', 'Maria Souza', ''],
    ['PIX RECEBIDO MARIA DE SOUZA', 'Maria Souza', ''],
    ['Pix - Recebido - 24/12 10:32 00012345678901 MARIA DE SOUZA', 'Maria Souza', '12345678901'],
    ['Pix recebido de Maria de Souza', 'Maria Souza', ''],
    ['TED RECEBIDA MARIA DE SOUZA', 'Maria Souza', ''],
    ['CRED PIX MARIA DE SOUZA 12.345.678/0001-90', 'Maria Souza', '12345678000190'],
  ])('%s', (texto, nome, documento) => expect(lePagador(texto)).toMatchObject({ nome, documento }))
})

describe('comparação de nomes', () => {
  const nivel = (banco: string, naLista: string) => compara(palavras(banco), palavras(naLista)).nivel
  it.each([
    ['LUIS PEIXOTO', 'Luiz Peixoto'],
    ['TIAGO KOWALSKI', 'Thiago Kowalski'],
    ['MARIA APARECIDA DE SOUZA', 'Maria Aparecida Souza'],
    ['NOEMI ZANETT', 'Noemi Zanetti'],
    ['RAFAEL BITENCOURT', 'Rafael Bittencourt'],
    ['PADARIA SOL NASCENTE LTDA', 'Padaria Sol Nascente'],
  ])('%s é %s', (a, b) => expect(nivel(a, b)).toBe('certo'))
  it.each([
    ['PAULA PEIXOTO', 'Paulo Peixoto'],
    ['MARIA SOUZA COSTA', 'Maria Souza Lima'],
    ['JOAO SILVA', 'João Silvano'],
    ['MARIA SOUZA', 'Maria Aparecida Souza'],
    ['MARIA S', 'Maria Souza'],
    ['CARLOS ZANETTI', 'Noemi Zanetti'],
  ])('%s pode não ser %s', (a, b) => expect(nivel(a, b)).not.toBe('certo'))
})

describe('cruzamento', () => {
  it('nome e valor iguais: pagou', () => {
    expect(conta(extrato([10, 150, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10])).pagos).toEqual({ 'Maria Peixoto': 'pagou' })
  })

  it('pagou atrasado, com multa e juros', () => {
    expect(conta(extrato([15, 153.25, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10])).pagos).toEqual({ 'Maria Peixoto': 'Com R$ 3,25 a mais' })
  })

  it('valor menor nunca dá baixa', () => {
    const r = conta(extrato([10, 100, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10]))
    expect(r.pagos).toEqual({})
    expect(r.talvez).toEqual(['Maria Peixoto: Maria Peixoto (Falta R$ 50,00)'])
  })

  it('o marido que paga pela esposa vira pergunta', () => {
    const r = conta(extrato([10, 150, 'PIX RECEBIDO CARLOS PEIXOTO']), lista(['João Reis', 150, 10], ['Maria Peixoto', 150, 10]))
    expect(r).toMatchObject({ pagos: {}, talvez: ['Carlos Peixoto: Maria Peixoto (Mesmo sobrenome e mesmo valor)'] })
  })

  it('e no mês seguinte já se sabe', () => {
    const memoria = { [chaveDoNome(['carlos', 'peixoto'])]: chaveDoNome(['maria', 'peixoto']) }
    expect(conta(extrato([10, 150, 'PIX RECEBIDO CARLOS PEIXOTO']), lista(['Maria Peixoto', 150, 10]), undefined, memoria).pagos).toEqual({ 'Maria Peixoto': 'pagou' })
  })

  it('duas clientes com o mesmo nome e um pagamento só: pergunta', () => {
    const l = lista(['Maria Peixoto Reis', 150, 10], ['Maria Peixoto Lima', 150, 10])
    expect(conta(extrato([10, 150, 'PIX RECEBIDO MARIA PEIXOTO']), l).pagos).toEqual({})
    expect(Object.keys(conta(extrato([10, 150, 'PIX RECEBIDO MARIA PEIXOTO'], [11, 150, 'PIX RECEBIDO MARIA PEIXOTO']), l).pagos)).toHaveLength(2)
  })

  it('o nome mais completo ganha', () => {
    const r = conta(extrato([10, 150, 'PIX RECEBIDO MARIA PEIXOTO LIMA']), lista(['Maria Peixoto', 150, 10], ['Maria Peixoto Lima', 150, 10]))
    expect(r.pagos).toEqual({ 'Maria Peixoto Lima': 'pagou' })
  })

  it('CPF diferente derruba o nome igual, CPF igual vale mais que o nome', () => {
    const memo = 'Transferência recebida pelo Pix - MARIA PEIXOTO - •••.456.789-•• - NU'
    expect(conta(extrato([10, 150, memo]), lista(['Maria Peixoto', 150, 10, '11122233344'])).pagos).toEqual({})
    expect(conta(extrato([10, 150, memo]), lista(['Dona Mariinha', 150, 10, '12345678900'])).pagos).toEqual({ 'Dona Mariinha': 'pagou' })
  })

  it('um Pix para duas contas da mesma pessoa, e dois Pix para uma conta', () => {
    expect(conta(extrato([10, 250, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10], ['Maria Peixoto', 100, 20])).pagos).toEqual({
      'Maria Peixoto': 'Um pagamento só para as duas contas',
    })
    expect(conta(extrato([9, 100, 'PIX RECEBIDO MARIA PEIXOTO'], [10, 50, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10])).pagos).toEqual({
      'Maria Peixoto': 'Pagou em 2 vezes',
    })
  })

  it('a mãe que paga os dois filhos juntos', () => {
    const r = conta(extrato([10, 300, 'PIX RECEBIDO ANA ZANETTI']), lista(['Pedro Zanetti', 150, 10], ['Lia Zanetti', 150, 10], ['João Reis', 300, 10]))
    expect(r.talvez[0]).toContain('Pedro Zanetti + Lia Zanetti')
  })

  it('Pix devolvido não conta como pagamento', () => {
    const r = conta(extrato([10, 150, 'PIX RECEBIDO MARIA PEIXOTO'], [10, -150, 'PIX DEVOLVIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10]))
    expect(r).toMatchObject({ pagos: {}, talvez: [], avisos: ['Caiu em 10/12 e foi devolvido'] })
  })

  it('o pagamento do mês passado não quita o deste mês, mas aparece como aviso', () => {
    const r = conta(extrato([-20, 150, 'PIX RECEBIDO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10]))
    expect(r).toMatchObject({ pagos: {}, talvez: [], avisos: ['Caiu R$ 150,00 em 10/11'] })
  })

  it('a resposta da pessoa vale mais que a conta', () => {
    const e = extrato([10, 150, 'PIX RECEBIDO FULANO DESCONHECIDO'])
    const l = lista(['Maria Peixoto', 150, 10])
    expect(conta(e, l, new Map([[0, [0]]])).pagos).toEqual({ 'Maria Peixoto': 'pagou' })
    expect(conta(e, l, new Map([[0, []]]))).toMatchObject({ pagos: {}, talvez: [] })
  })

  it('"não é" tira a sugestão e passa para a próxima', () => {
    const e = extrato([10, 150, 'PIX RECEBIDO CARLOS PEIXOTO'])
    const l = lista(['Maria Peixoto', 150, 10], ['João Reis', 150, 10])
    const { duvidas } = casa(e, l, { recusas: new Map([[0, new Set([0])]]) })
    expect(duvidas[0].opcoes.map((o) => o.cobrancas[0].nome)).toEqual(['João Reis'])
  })

  it('dinheiro que não é da lista fica de fora, e saída nunca paga conta', () => {
    const r = conta(extrato([10, 77, 'PIX RECEBIDO CARLOS REIS'], [10, -150, 'PIX ENVIADO MARIA PEIXOTO']), lista(['Maria Peixoto', 150, 10]))
    expect(r).toEqual({ pagos: {}, talvez: [], fora: 1, avisos: [] })
  })
})
