/** Dinheiro sempre em centavos inteiros, para a soma nunca errar por arredondamento. */
export type Centavos = number

/** Dias desde 1/1/1970. Diferença entre datas vira uma subtração. */
export type Dia = number

/** Uma linha do extrato. Valor negativo é dinheiro que saiu. */
export interface Lancamento {
  id: number
  dia: Dia | null
  valor: Centavos
  texto: string
}

/** Uma linha da lista de quem precisa pagar. */
export interface Cobranca {
  id: number
  nome: string
  valor: Centavos
  vence: Dia | null
  /** Só os números do CPF ou CNPJ, se a lista tiver. */
  documento: string
}
