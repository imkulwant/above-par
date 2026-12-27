export declare function sealFolder(o: {
  rawDir: string
  outDir: string
  passphrase: string
  newPassphrase?: boolean
  now?: Date
}): Promise<{ changed: string[] }>
