export declare function findLeaks(
  files: { path: string; bytes: Uint8Array }[],
  symbols: string[],
): string[]
export declare function scanFolder(
  dir: string,
  symbolsDir?: string,
): Promise<string[]>
