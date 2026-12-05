import { Context, Effect, Layer } from 'effect'
import { extractText, getDocumentProxy } from 'unpdf'
import { PdfExtractionError } from '#domain/Errors'

/** Plain-text extraction from PDF bytes. */
export class PdfText extends Context.Service<
  PdfText,
  {
    extract(file: { readonly filename: string; readonly bytes: Uint8Array }): Effect.Effect<string, PdfExtractionError>
  }
>()('ffu-analyzer-ts/server/ingest/PdfText') {
  static readonly layer: Layer.Layer<PdfText> = Layer.succeed(
    PdfText,
    PdfText.of({
      extract: Effect.fn('PdfText.extract')(({ filename, bytes }) =>
        Effect.tryPromise({
          try: () => getDocumentProxy(bytes).then((pdf) => extractText(pdf, { mergePages: true })),
          catch: (cause) => new PdfExtractionError({ filename, message: String(cause) }),
        }).pipe(Effect.map(({ text }) => text)),
      ),
    }),
  )

  /** Treats the bytes as UTF-8 text; fails for files named `*.broken.pdf`. */
  static readonly layerTest: Layer.Layer<PdfText> = Layer.succeed(
    PdfText,
    PdfText.of({
      extract: ({ filename, bytes }) =>
        filename.endsWith('.broken.pdf')
          ? Effect.fail(new PdfExtractionError({ filename, message: 'Invalid PDF structure' }))
          : Effect.succeed(new TextDecoder().decode(bytes)),
    }),
  )
}
