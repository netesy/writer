/** currentbufferDocumentationRightYesthistimessavereturnedThatoneportion:TextdifferencefromserviceendStandardize,Noexternal synchronization. */
export function isOwnSaveEcho(saved: { readonly document: unknown } | undefined, document: unknown): boolean {
  return !!saved && saved.document === document
}
