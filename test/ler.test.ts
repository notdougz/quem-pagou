import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { achaData, dia, leData } from '../src/ler/data'
import { leDinheiro } from '../src/ler/dinheiro'
import { lePlanilha } from '../src/ler/planilha'
import { leExtrato, leLista } from '../src/ler/texto'

const resumo = (texto: string) => leExtrato(texto).map((l) => [l.dia, l.valor, l.texto])
const d = (m: number, x: number) => dia(2026, m, x)

describe('dinheiro', () => {
  it.each([
    ['R$ 1.234,56', 123456],
    ['1234.56', 123456],
    ['1,234.56', 123456],
    ['1.200', 120000],
    ['150', 15000],
    ['150,5', 15050],
    ['-R$ 80,00', -8000],
    ['80,00-', -8000],
    ['(80,00)', -8000],
    ['80,00 D', -8000],
    ['80,00 C', 8000],
    ['150.0000', 15000],
    ['1.234.567,89', 123456789],
  ])('%s', (texto, centavos) => expect(leDinheiro(texto)).toBe(centavos))
  it.each(['', 'abc', '10/12/2026', '12:30', 'R$', '1.2.3,4,5'])('%s não é dinheiro', (t) => expect(leDinheiro(t)).toBeNull())
})

describe('data', () => {
  it('entende os jeitos que os bancos escrevem', () => {
    expect(leData('24/12/2026', 2020)).toBe(d(12, 24))
    expect(leData('24/12/26', 2020)).toBe(d(12, 24))
    expect(leData('2026-12-24T10:20:30', 2020)).toBe(d(12, 24))
    expect(leData('24/12', 2026)).toBe(d(12, 24))
    expect(achaData('24 DEZ 2026 Total de entradas', 2020)?.dia).toBe(d(12, 24))
  })
  it('recusa dia que não existe', () => expect(leData('31/02/2026', 2026)).toBeNull())
})

describe('extrato', () => {
  it('OFX, com as marcas abertas', () => {
    const ofx = `OFXHEADER:100\nENCODING:USASCII\n<OFX><BANKTRANLIST>
<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261210120000[-3:BRT]\n<TRNAMT>150.00\n<FITID>a1\n<MEMO>PIX TRANSF MARIA S10/12\n</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261211</DTPOSTED><TRNAMT>-42,90</TRNAMT><FITID>a2</FITID><MEMO>LUZ &amp; FOR&#199;A</MEMO></STMTTRN>
</BANKTRANLIST></OFX>`
    expect(resumo(ofx)).toEqual([
      [d(12, 10), 15000, 'PIX TRANSF MARIA S10/12'],
      [d(12, 11), -4290, 'LUZ & FORÇA'],
    ])
  })

  it('CSV do Nubank', () => {
    const csv = `Data,Valor,Identificador,Descrição
10/12/2026,150.00,67a,"Transferência recebida pelo Pix - MARIA SOUZA - •••.456.789-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 1 Conta: 2"
11/12/2026,-30.50,67b,Compra no débito - PADARIA`
    const r = resumo(csv)
    expect(r.map((l) => l.slice(0, 2))).toEqual([[d(12, 10), 15000], [d(12, 11), -3050]])
    expect(r[0][2]).toContain('MARIA SOUZA')
  })

  it('CSV do Inter, com linhas soltas antes do cabeçalho e coluna de saldo', () => {
    const csv = `Extrato Conta Corrente
Conta ;12345
Período ;01/12/2026 a 31/12/2026
Saldo ;1.000,00

Data Lançamento;Histórico;Descrição;Valor;Saldo
10/12/2026;Pix recebido;Maria Souza;150,00;1.150,00
11/12/2026;Pix enviado;Mercado;-50,00;1.100,00`
    expect(resumo(csv)).toEqual([
      [d(12, 10), 15000, 'Pix recebido - Maria Souza'],
      [d(12, 11), -5000, 'Pix enviado - Mercado'],
    ])
  })

  it('CSV do Bradesco, com crédito e débito em colunas separadas', () => {
    const csv = `Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)
10/12/26;TRANSFERENCIA PIX REM: MARIA SOUZA 10/12;1234567;150,00;;1.150,00
11/12/26;TARIFA BANCARIA;7654321;;12,50;1.137,50`
    expect(resumo(csv).map((l) => l.slice(0, 2))).toEqual([[d(12, 10), 15000], [d(12, 11), -1250]])
  })

  it('texto copiado do PDF, com a data num título', () => {
    const pdf = `10 DEZ 2026 Total de entradas + 350,00
Transferência recebida pelo Pix
MARIA SOUZA - •••.456.789-•• 150,00
Transferência recebida pelo Pix JOAO PEIXOTO 200,00
Saldo do dia 1.350,00`
    expect(resumo(pdf).map((l) => l.slice(0, 2))).toEqual([[d(12, 10), 15000], [d(12, 10), 20000]])
  })

  it('texto com data, valor e saldo na mesma linha', () => {
    expect(resumo('Banco Exemplo\nExtrato de 01/12/2026 a 31/12/2026\n10/12/2026 PIX RECEBIDO MARIA SOUZA 150,00 1.150,00\n11/12/2026 PIX ENVIADO LOJA 20,00 D 1.130,00')).toEqual([
      [d(12, 10), 15000, 'PIX RECEBIDO MARIA SOUZA'],
      [d(12, 11), -2000, 'PIX ENVIADO LOJA'],
    ])
  })

  it('o .xls que por dentro é uma página HTML', () => {
    const html = `<table><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr><tr><td>10/12/2026</td><td>PIX&nbsp;RECEBIDO <b>MARIA</b></td><td>150,00</td></tr></table>`
    expect(resumo(html)).toEqual([[d(12, 10), 15000, 'PIX RECEBIDO MARIA']])
  })

  it('arquivo que não é extrato não inventa linha', () => {
    expect(leExtrato('Era uma vez\num gato de botas')).toEqual([])
    expect(leExtrato('')).toEqual([])
  })
})

describe('lista', () => {
  const extrato = leExtrato('Data,Valor,Descrição\n20/12/2026,1.00,X\n20/12/2026,1.00,Y')
  const le = (t: string) => leLista(t, extrato).map((c) => [c.nome, c.valor, c.vence])

  it('escrita à mão, de vários jeitos', () => {
    expect(le('Maria Souza 150,00 10/12\n2) João Peixoto - R$ 200 - dia 5\n• Padaria Sol, R$ 1.200,00\nAna 90')).toEqual([
      ['Maria Souza', 15000, d(12, 10)],
      ['João Peixoto', 20000, d(12, 5)],
      ['Padaria Sol', 120000, null],
      ['Ana', 9000, null],
    ])
  })

  it('colada da planilha', () => {
    expect(le('Cliente\tValor\tVencimento\nMaria Souza\t150,00\t10/12/2026\nJoão\tR$ 200,00\t05/12/2026')).toEqual([
      ['Maria Souza', 15000, d(12, 10)],
      ['João', 20000, d(12, 5)],
    ])
    expect(le('Maria Souza\t150\nJoão\t200')).toEqual([['Maria Souza', 15000, null], ['João', 20000, null]])
  })

  it('arquivo .xlsx, com título em cima e total embaixo', async () => {
    const linhas = await lePlanilha(new Uint8Array(readFileSync('test/arquivos/lista.xlsx')))
    expect(leLista(linhas, extrato).map((c) => [c.nome, c.valor, c.vence])).toEqual([
      ['Maria Souza', 15000, d(12, 10)],
      ['João & Lia Peixoto', 21250, d(12, 10)],
      ['Noemi Zanetti', 150000, d(12, 15)],
    ])
  })
})
