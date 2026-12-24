import type { Linhas } from './tabela'
import { semEntidades } from './ofx'

/**
 * Lê .xlsx sem biblioteca: o arquivo é um zip com XML dentro, e o navegador já sabe descomprimir.
 * O limite vale para o tamanho aberto, porque um zip pequeno pode esconder gigabytes.
 */
const LIMITE = 30_000_000

export async function abreZip(bytes: Uint8Array): Promise<Map<string, () => Promise<string>>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let fim = bytes.length - 22
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--
  if (fim < 0) throw new Error('zip')
  const total = v.getUint16(fim + 10, true)
  let p = v.getUint32(fim + 16, true)
  const arquivos = new Map<string, () => Promise<string>>()
  for (let i = 0; i < total && v.getUint32(p, true) === 0x02014b50; i++) {
    const metodo = v.getUint16(p + 10, true)
    const tamanho = v.getUint32(p + 20, true)
    const [n, extra, nota] = [28, 30, 32].map((o) => v.getUint16(p + o, true))
    const local = v.getUint32(p + 42, true)
    const nome = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + n))
    arquivos.set(nome, async () => {
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
      const dado = bytes.subarray(inicio, inicio + tamanho)
      return new TextDecoder().decode(metodo === 0 ? dado : await infla(dado))
    })
    p += 46 + n + extra + nota
  }
  return arquivos
}

async function infla(dado: Uint8Array): Promise<Uint8Array> {
  const fluxo = new Blob([dado as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const partes: Uint8Array[] = []
  let soma = 0
  const leitor = fluxo.getReader()
  for (;;) {
    const { done, value } = await leitor.read()
    if (done) break
    soma += value.length
    if (soma > LIMITE) {
      await leitor.cancel()
      throw new Error('grande')
    }
    partes.push(value)
  }
  const tudo = new Uint8Array(soma)
  let onde = 0
  for (const p of partes) {
    tudo.set(p, onde)
    onde += p.length
  }
  return tudo
}

const textos = (xml: string) => semEntidades([...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(''))

const coluna = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

/** Formatos de data do Excel: os de fábrica vão do 14 ao 22, os outros têm dia, mês ou ano no desenho. */
function estilosDeData(xml: string): Set<number> {
  const deData = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22])
  for (const m of xml.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g))
    if (/[dmy]/i.test(m[2].replace(/"[^"]*"|&quot;.*?&quot;|\[[^\]]*\]|\\./g, ''))) deData.add(+m[1])
  const estilos = new Set<number>()
  const celulas = xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] ?? ''
  ;[...celulas.matchAll(/<xf\s[^>]*>/g)].forEach((m, i) => {
    if (deData.has(+(m[0].match(/numFmtId="(\d+)"/)?.[1] ?? 0))) estilos.add(i)
  })
  return estilos
}

export async function lePlanilha(bytes: Uint8Array): Promise<Linhas> {
  const zip = await abreZip(bytes)
  const abre = async (nome: string) => (await zip.get(nome)?.()) ?? ''
  const folha = [...zip.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0]
  if (!folha) throw new Error('zip')
  const [compartilhados, estilos, xml] = await Promise.all([abre('xl/sharedStrings.xml'), abre('xl/styles.xml'), abre(folha)])
  const frases = [...compartilhados.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]))
  const deData = estilosDeData(estilos)

  const linhas: Linhas = []
  for (const l of xml.matchAll(/<row[\s>][\s\S]*?<\/row>/g)) {
    const linha: string[] = []
    for (const c of l[0].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/r="([A-Z]+\d+)"/)?.[1]
      const j = ref ? coluna(ref) : linha.length
      if (j > 60) continue
      const tipo = c[1].match(/t="(\w+)"/)?.[1]
      const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? ''
      let texto = ''
      if (tipo === 's') texto = frases[+v] ?? ''
      else if (tipo === 'inlineStr') texto = textos(c[2] ?? '')
      else if (tipo === 'str') texto = semEntidades(v)
      else if (v && deData.has(+(c[1].match(/s="(\d+)"/)?.[1] ?? -1)) && +v > 20000)
        texto = new Date(Math.round((+v - 25569) * 864e5)).toISOString().slice(0, 10)
      else if (v) texto = String(Math.round(+v * 100) / 100)
      while (linha.length < j) linha.push('')
      linha[j] = texto.replace(/\s+/g, ' ').trim()
    }
    if (linha.some(Boolean)) linhas.push(linha)
  }
  return linhas
}
