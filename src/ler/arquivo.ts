import { lePlanilha } from './planilha'
import type { Linhas } from './tabela'

/** Erro com texto pronto para a pessoa ler. */
export class Recado extends Error {}

const LIMITE = 15_000_000

function decodifica(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // Banco brasileiro ainda exporta na codificação antiga do Windows.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export async function leArquivo(arquivo: File): Promise<string | Linhas> {
  if (arquivo.size > LIMITE) throw new Recado('Esse arquivo tem mais de 15 MB. Exporte um período menor.')
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const comeco = String.fromCharCode(...bytes.subarray(0, 8))
  if (comeco.startsWith('PK')) {
    try {
      return await lePlanilha(bytes)
    } catch {
      throw new Recado('Não consegui abrir essa planilha. Salve como CSV e tente de novo.')
    }
  }
  if (comeco.startsWith('%PDF')) {
    const { lePdf } = await import('./pdf')
    return lePdf(bytes)
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Recado('Esse Excel é do formato antigo (.xls). Abra e salve como .xlsx ou CSV.')
  return decodifica(bytes)
}
