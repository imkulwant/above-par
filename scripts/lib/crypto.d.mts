export declare const ITERATIONS: number
export declare const SALT_BYTES: number
export declare const MIN_PASSPHRASE: number
export declare const NAME: RegExp
export declare const BIN: RegExp
export declare function normalise(passphrase: string): string
export declare function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey>
export declare function sealFile(
  key: CryptoKey,
  name: string,
  json: string,
): Promise<{ path: string; bytes: Uint8Array }>
export declare function openFile(
  key: CryptoKey,
  name: string,
  bytes: Uint8Array,
): Promise<string>
