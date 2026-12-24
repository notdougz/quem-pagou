import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import trabalhador from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Recado } from './arquivo'

GlobalWorkerOptions.workerSrc = trabalhador

const PAGINAS = 60

/** O PDF só guarda pedaços de texto com posição. Quem está na mesma altura volta a ser uma linha. */
export async function lePdf(bytes: Uint8Array): Promise<string> {
  const tarefa = getDocument({ data: bytes, disableFontFace: true, useSystemFonts: false })
  try {
    const pdf = await tarefa.promise
    if (pdf.numPages > PAGINAS) throw new Recado(`Esse PDF tem ${pdf.numPages} páginas. Baixe um período menor.`)
    const linhas: string[] = []
    for (let n = 1; n <= pdf.numPages; n++) {
      const pagina = await pdf.getPage(n)
      const { items } = await pagina.getTextContent()
      const pedacos = items.flatMap((i) => ('str' in i && i.str.trim() ? [{ x: i.transform[4], y: i.transform[5], t: i.str }] : []))
      pedacos.sort((a, b) => b.y - a.y || a.x - b.x)
      let atual: typeof pedacos = []
      const fecha = () => {
        if (atual.length) linhas.push(atual.sort((a, b) => a.x - b.x).map((p) => p.t.trim()).join(' '))
        atual = []
      }
      for (const p of pedacos) {
        if (atual.length && Math.abs(atual[0].y - p.y) > 2.5) fecha()
        atual.push(p)
      }
      fecha()
    }
    if (!linhas.length) throw new Recado('Esse PDF é uma foto, sem texto para ler. Baixe o OFX ou o CSV no site do banco.')
    return linhas.join('\n')
  } catch (e) {
    if (e instanceof Recado) throw e
    if ((e as Error).name === 'PasswordException') throw new Recado('Esse PDF tem senha. Abra, imprima como PDF sem senha e tente de novo.')
    throw new Recado('Não consegui ler esse PDF. Baixe o OFX ou o CSV no site do banco.')
  } finally {
    void tarefa.destroy()
  }
}
