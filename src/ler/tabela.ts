import type { Cobranca, Lancamento } from '../tipos'
import { leData } from './data'
import { leDinheiro } from './dinheiro'
import { semAcento } from '../motor/nomes'

export type Linhas = string[][]

/** Lê CSV de qualquer banco: descobre o separador e respeita aspas. */
export function leCsv(texto: string): Linhas {
  const separador = achaSeparador(texto)
  if (!separador) return []
  const linhas: Linhas = []
  let linha: string[] = []
  let celula = ''
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) {
      if (c !== '"') celula += c
      else if (texto[i + 1] === '"') {
        celula += '"'
        i++
      } else aspas = false
    } else if (c === '"' && celula.trim() === '') {
      aspas = true
      celula = ''
    } else if (c === separador) {
      linha.push(celula.trim())
      celula = ''
    } else if (c === '\n') {
      linha.push(celula.trim())
      linhas.push(linha)
      linha = []
      celula = ''
    } else if (c !== '\r') celula += c
  }
  linha.push(celula.trim())
  linhas.push(linha)
  return linhas.filter((l) => l.some(Boolean))
}

/** O separador certo é o que divide mais linhas no mesmo número de partes. */
function achaSeparador(texto: string): string | null {
  const amostra = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 60)
  let melhor: string | null = null
  let nota = 0
  for (const s of ['\t', ';', '|', ',']) {
    const contagem = new Map<number, number>()
    for (const l of amostra) {
      const n = l.replace(/"[^"]*"/g, '').split(s).length
      // Vírgula entre dígitos é centavo, não separador.
      const falsas = s === ',' ? (l.replace(/"[^"]*"/g, '').match(/\d,\d{2}(?!\d)/g)?.length ?? 0) : 0
      if (n - falsas > 1) contagem.set(n, (contagem.get(n) ?? 0) + 1)
    }
    const maior = Math.max(0, ...contagem.values())
    if (maior > nota && maior >= amostra.length * 0.3) {
      nota = maior
      melhor = s
    }
  }
  return melhor
}

const chave = (t: string) => semAcento(t).replace(/[^a-z ]/g, ' ').replace(/ +/g, ' ').trim()

const CABECALHO = {
  data: /^(data|dt|date|dia)\b|\bdata\b/,
  vence: /venc|\bdata\b|\bdia\b/,
  valor: /valor|quantia|montante|amount|\bvlr\b|mensalidade|preco|total/,
  entrada: /credito|entrada|recebid/,
  saida: /debito|saida|pago|enviad/,
  saldo: /saldo|balance/,
  tipo: /^(tipo|d c|c d|natureza|dc|cd|operacao)$/,
  nome: /nome|cliente|alun|paciente|morador|sacado|pagador|devedor|empresa|quem|responsavel|inquilino|razao/,
  documento: /cpf|cnpj|documento/,
  codigo: /identificador|codigo|\bid\b|autenticacao|n doc|numero|agencia|conta/,
}

interface Colunas {
  cabecalho: number
  mapa: Partial<Record<keyof typeof CABECALHO, number>>
}

function achaCabecalho(linhas: Linhas, precisa: (keyof typeof CABECALHO)[][]): Colunas | null {
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const nomes = linhas[i].map(chave)
    if (nomes.length < 2 || linhas[i].some((c) => leDinheiro(c) !== null && /[.,]\d\d$/.test(c))) continue
    const mapa: Colunas['mapa'] = {}
    for (const k of Object.keys(CABECALHO) as (keyof typeof CABECALHO)[]) {
      const j = nomes.findIndex((n) => n.length > 0 && n.length < 40 && CABECALHO[k].test(n))
      if (j >= 0) mapa[k] = j
    }
    // "Saldo do dia" não é a coluna de valor.
    if (mapa.valor !== undefined && mapa.valor === mapa.saldo) delete mapa.valor
    if (precisa.every((grupo) => grupo.some((k) => mapa[k] !== undefined))) return { cabecalho: i, mapa }
  }
  return null
}

const largura = (linhas: Linhas) => Math.max(0, ...linhas.map((l) => l.length))

/** Sem cabeçalho, a coluna é reconhecida pelo que tem dentro. */
function colunaQue(linhas: Linhas, ve: (c: string) => boolean, menos: number[] = []): number {
  let melhor = -1
  let nota = 0
  for (let j = 0; j < largura(linhas); j++) {
    if (menos.includes(j)) continue
    const n = linhas.filter((l) => l[j] && ve(l[j])).length
    if (n > nota && n >= linhas.length * 0.5) {
      nota = n
      melhor = j
    }
  }
  return melhor
}

const temLetra = (c: string) => /\p{L}{2}/u.test(c)

export function extratoDaTabela(linhas: Linhas, ano: number): Omit<Lancamento, 'id'>[] {
  const achado = achaCabecalho(linhas, [['data'], ['valor', 'entrada']])
  const corpo = achado ? linhas.slice(achado.cabecalho + 1) : linhas
  const mapa: Colunas['mapa'] = achado?.mapa ?? {}
  if (!achado) {
    mapa.data = colunaQue(corpo, (c) => leData(c, ano) !== null)
    mapa.valor = colunaQue(corpo, (c) => leData(c, ano) === null && leDinheiro(c) !== null && /\d[.,]\d/.test(c))
    if (mapa.data < 0 || mapa.valor < 0) return []
  }
  const soValor = mapa.valor !== undefined
  const fora = new Set(
    (['data', 'valor', 'entrada', 'saida', 'saldo', 'tipo', 'codigo'] as const)
      .filter((k) => k !== 'entrada' || !soValor)
      .filter((k) => k !== 'saida' || !soValor)
      .map((k) => mapa[k])
      .filter((j) => j !== undefined),
  )
  const saida: Omit<Lancamento, 'id'>[] = []
  for (const l of corpo) {
    const dia = leData(l[mapa.data!] ?? '', ano)
    if (dia === null) continue
    let valor: number | null = null
    if (soValor) {
      valor = leDinheiro(l[mapa.valor!] ?? '')
      const tipo = mapa.tipo !== undefined ? chave(l[mapa.tipo] ?? '') : ''
      if (valor !== null && valor > 0 && /^(d|deb|debito|saida|enviad\w*|pagamento)$/.test(tipo)) valor = -valor
    } else {
      const entrou = leDinheiro(l[mapa.entrada!] ?? '')
      const saiu = mapa.saida !== undefined ? leDinheiro(l[mapa.saida] ?? '') : null
      valor = entrou ? Math.abs(entrou) : saiu ? -Math.abs(saiu) : null
    }
    if (!valor) continue
    const texto = l
      .filter((c, j) => !fora.has(j) && c && leDinheiro(c) === null && leData(c, ano) === null)
      .join(' - ')
    saida.push({ dia, valor, texto })
  }
  return saida
}

export function listaDaTabela(linhas: Linhas, ano: number): Omit<Cobranca, 'id'>[] {
  const achado = achaCabecalho(linhas, [['nome'], ['valor']])
  const corpo = achado ? linhas.slice(achado.cabecalho + 1) : linhas
  const mapa: Colunas['mapa'] = achado?.mapa ?? {}
  if (!achado) {
    mapa.vence = colunaQue(corpo, (c) => leData(c, ano) !== null)
    mapa.documento = colunaQue(corpo, (c) => /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$|^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(c))
    mapa.nome = colunaQue(corpo, temLetra, [mapa.vence, mapa.documento])
    const dinheiro = (c: string) => leData(c, ano) === null && leDinheiro(c) !== null
    const outras = [mapa.vence, mapa.documento, mapa.nome]
    mapa.valor = colunaQue(corpo, (c) => dinheiro(c) && /[.,]\d\d$|r\$/i.test(c), outras)
    if (mapa.valor < 0) mapa.valor = colunaQue(corpo, dinheiro, outras)
    if (mapa.nome < 0 || mapa.valor < 0) return []
  }
  const saida: Omit<Cobranca, 'id'>[] = []
  for (const l of corpo) {
    const nome = (l[mapa.nome!] ?? '').replace(/\s+/g, ' ').trim()
    const valor = leDinheiro(l[mapa.valor!] ?? '')
    if (!temLetra(nome) || !valor || valor < 0 || /^(sub)?total\b/i.test(nome)) continue
    saida.push({
      nome,
      valor,
      vence: mapa.vence !== undefined && mapa.vence >= 0 ? leData(l[mapa.vence] ?? '', ano) : null,
      documento: mapa.documento !== undefined && mapa.documento >= 0 ? (l[mapa.documento] ?? '').replace(/\D/g, '') : '',
    })
  }
  return saida
}
