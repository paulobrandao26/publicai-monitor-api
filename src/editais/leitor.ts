import * as mammoth from 'mammoth';
import type { Pagina } from './trechos';

export type Formato = 'pdf' | 'docx' | 'outro';

/** Olha os primeiros bytes: o nome do arquivo no PNCP nem sempre tem a extensão certa. */
export function descobrirFormato(dados: Buffer): Formato {
  if (dados.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  // .docx é um zip que tem a pasta "word/" dentro.
  if (dados.subarray(0, 2).toString() === 'PK' && dados.includes('word/'))
    return 'docx';
  return 'outro';
}

export async function lerPaginas(
  dados: Buffer,
  formato: 'pdf' | 'docx',
): Promise<Pagina[]> {
  if (formato === 'docx') {
    // No Node a biblioteca lê `buffer`; no Cloudflare, `arrayBuffer`.
    const entrada = {
      buffer: dados,
      arrayBuffer: new Uint8Array(dados).buffer,
    };
    const { value } = await mammoth.extractRawText(entrada);
    return [{ numero: null, texto: value }];
  }
  // A biblioteca só existe em ESM, por isso o import dentro da função.
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(dados));
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map((texto, i) => ({ numero: i + 1, texto }));
  } finally {
    await pdf.loadingTask.destroy();
  }
}
