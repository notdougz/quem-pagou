import { palavras } from './nomes'

/** O que dá para saber de quem pagou, lendo a linha do banco. */
export interface Pagador {
  nome: string
  palavras: string[]
  /** CPF como o banco mostra: completo, ou com os seis números do meio e o resto em "?". */
  documento: string
}

const MIOLO = /[•*xX]{3}[.\s]?(\d{3})[.\s]?(\d{3})[-\s]?[•*xX]{2}/
const CPF = /(?<!\d)(\d{3})\.?(\d{3})\.?(\d{3})-?(\d{2})(?!\d)/
const CNPJ = /(?<!\d)(\d{2})\.?(\d{3})\.?(\d{3})\/?(\d{4})-?(\d{2})(?!\d)/

function achaDocumento(texto: string): string {
  const miolo = texto.match(MIOLO)
  if (miolo) return `???${miolo[1]}${miolo[2]}??`
  const cnpj = texto.match(CNPJ)
  // O Banco do Brasil completa o CPF com três zeros na frente.
  if (cnpj) return /^000\d{11}$/.test(cnpj[0]) ? cnpj[0].slice(3) : cnpj.slice(1).join('')
  const cpf = texto.match(CPF)
  return cpf ? cpf.slice(1).join('') : ''
}

export function mesmoDocumento(doBanco: string, daLista: string): boolean | null {
  if (!doBanco || !daLista) return null
  if (doBanco.length !== daLista.length) return null
  return [...doBanco].every((c, i) => c === '?' || c === daLista[i])
}

/** Cada banco escreve o Pix de um jeito. A ordem vai do mais específico para o mais solto. */
const FORMATOS: RegExp[] = [
  // Nubank: "Transferência recebida pelo Pix - MARIA SOUZA - •••.456.789-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 1 Conta: 2"
  /transfer[eê]ncia recebida(?: pelo pix)?\s*[-–]\s*(.+?)\s*[-–]\s*(?=[•*x\d])/i,
  // Inter: Pix recebido: "Cp :18236120-Maria Souza"
  /pix recebido[^"]*"\s*(?:cp\s*:?\s*\d+\s*-\s*)?([^"]+)"?/i,
  // Banco do Brasil: "Pix - Recebido - 24/12 10:32 00012345678901 MARIA SOUZA"
  /pix\s*-\s*recebido.*?\d{2}:\d{2}\s+(?:\d{11,14}\s+)?(\D+)/i,
  // Bradesco: "TRANSFERENCIA PIX REM: MARIA SOUZA 24/12"
  /\brem(?:etente)?\s*[:.]\s*(\D+)/i,
  // Itaú: "PIX TRANSF MARIA S24/12"
  /pix\s+transf\w*\s+(\D+?)\s*(?:\d{2}\/\d{2}.*)?$/i,
  // Santander, C6 e parecidos: "PIX RECEBIDO MARIA SOUZA", "Pix recebido de Maria Souza"
  /(?:pix|ted|doc|transf\w*|transfer[eê]ncia|cr[eé]d\w*|dep\w*)[\s-]+(?:pix[\s-]+)?recebid[oa]s?(?:\s+(?:pix|de|por))*[\s:-]+(\D+)/i,
]

const RUIDO = new Set(
  `pix ted doc tef tev qr code qrcode estatico dinamico recebido recebida recebidos recebimento receb transf transferencia
  credito cred creditado deposito dep dinheiro entre contas conta corrente cc agencia ag banco bco chave cpf cnpj cel celular
  email via app remetente rem origem pagamento pagto pgto pag liquidacao cobranca boleto titulo valor saldo mesma titularidade
  em outra if compra venda cartao mov movimento lancamento cp internet mobile`.split(/\s+/),
)

export function lePagador(texto: string): Pagador {
  const documento = achaDocumento(texto)
  for (const re of FORMATOS) {
    const nome = texto.match(re)?.[1]?.trim()
    if (!nome) continue
    const p = palavras(nome).filter((x) => !RUIDO.has(x))
    if (p.some((x) => x.length > 2)) return { nome: limpa(p), palavras: p, documento }
  }
  const p = palavras(texto).filter((x) => !RUIDO.has(x))
  return { nome: limpa(p), palavras: p, documento }
}

const limpa = (p: string[]) => p.map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')

export const ehDevolucao = (texto: string) => /devolu|devolv|estorn/i.test(texto)
