export declare function unsealFolder(o: {
  dataDir: string
  rawDir: string
  passphrase: string
}): Promise<{ files: string[] }>
