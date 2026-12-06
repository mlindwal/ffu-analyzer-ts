import { Context, Effect, Layer } from 'effect'
import { extractText, getDocumentProxy } from 'unpdf'
import type { PageText } from '#domain/Chunking'
import { PdfExtractionError } from '#domain/Errors'

export class PdfText extends Context.Service<
  PdfText,
  {
    extractPages(file: {
      readonly filename: string
      readonly bytes: Uint8Array
    }): Effect.Effect<ReadonlyArray<PageText>, PdfExtractionError>
  }
>()('ffu-analyzer-ts/server/ingest/PdfText') {
  static readonly layer: Layer.Layer<PdfText> = Layer.succeed(
    PdfText,
    PdfText.of({
      extractPages: Effect.fn('PdfText.extractPages')(({ filename, bytes }) =>
        Effect.tryPromise({
          try: () => getDocumentProxy(bytes).then((pdf) => extractText(pdf, { mergePages: false })),
          catch: (cause) => new PdfExtractionError({ filename, message: String(cause) }),
        }).pipe(Effect.map(({ text }) => text.map((pageText, i) => ({ page: i + 1, text: pageText })))),
      ),
    }),
  )

  static readonly layerTest: Layer.Layer<PdfText> = Layer.succeed(
    PdfText,
    PdfText.of({
      extractPages: ({ filename, bytes }) =>
        filename.endsWith('.broken.pdf')
          ? Effect.fail(new PdfExtractionError({ filename, message: 'Invalid PDF structure' }))
          : Effect.succeed(
              new TextDecoder()
                .decode(bytes)
                .split('\f')
                .map((text, i) => ({ page: i + 1, text })),
            ),
    }),
  )
}
