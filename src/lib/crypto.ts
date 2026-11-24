import { argon2id } from 'hash-wasm';

export const CVARENC1_MAGIC = new Uint8Array([0x43, 0x56, 0x41, 0x52, 0x45, 0x4e, 0x43, 0x31]); // "CVARENC1"
export const CVARENC1_HEADER_LEN = 48;
export const CVARENC1_TAG_LEN = 16;
export const CVARENC1_MIN_LEN = CVARENC1_HEADER_LEN + CVARENC1_TAG_LEN;

export interface Cvarenc1Header {
  mCost: number;
  tCost: number;
  pCost: number;
  salt: Uint8Array<ArrayBuffer>;
  nonce: Uint8Array<ArrayBuffer>;
  headerBytes: Uint8Array<ArrayBuffer>;
}

export function isCvarenc1Bytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < CVARENC1_MAGIC.byteLength) return false;
  for (let i = 0; i < CVARENC1_MAGIC.byteLength; i++) {
    if (bytes[i] !== CVARENC1_MAGIC[i]) return false;
  }
  return true;
}

export function parseCvarenc1Header(bytes: Uint8Array): Cvarenc1Header {
  if (!isCvarenc1Bytes(bytes)) {
    throw new Error('Invalid encrypted file: missing CVARENC1 magic header.');
  }
  if (bytes.byteLength < CVARENC1_MIN_LEN) {
    throw new Error(
      `Corrupted CVARENC1 file: expected at least ${CVARENC1_MIN_LEN} bytes, got ${bytes.byteLength}.`
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mCost = view.getUint32(8, true);
  const tCost = view.getUint32(12, true);
  const pCost = view.getUint32(16, true);

  if (pCost < 1 || pCost > 64) {
    throw new Error(`Invalid CVARENC1 header: parallelism p_cost=${pCost} out of bounds (1..64).`);
  }
  if (tCost < 1 || tCost > 100) {
    throw new Error(`Invalid CVARENC1 header: iterations t_cost=${tCost} out of bounds (1..100).`);
  }
  if (mCost < 8 * pCost || mCost > 1_048_576) {
    throw new Error(
      `Invalid CVARENC1 header: memory m_cost=${mCost} KiB out of bounds (${8 * pCost}..1048576).`
    );
  }

  const salt = new Uint8Array(bytes.subarray(20, 36));
  const nonce = new Uint8Array(bytes.subarray(36, 48));
  const headerBytes = new Uint8Array(bytes.subarray(0, CVARENC1_HEADER_LEN));

  return { mCost, tCost, pCost, salt, nonce, headerBytes };
}

export async function decryptCvarenc1(
  encryptedBytes: Uint8Array,
  password: string
): Promise<ArrayBuffer> {
  if (!password) {
    throw new Error('Password is required to decrypt a CVARENC1 file.');
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable in this browser context. ' +
        'Encrypted files require a Secure Context (https://, http://127.0.0.1, or http://localhost).'
    );
  }

  const { mCost, tCost, pCost, salt, nonce, headerBytes } = parseCvarenc1Header(encryptedBytes);
  const ciphertext = new Uint8Array(encryptedBytes.subarray(CVARENC1_HEADER_LEN));

  const derivedKey = await argon2id({
    password,
    salt,
    parallelism: pCost,
    iterations: tCost,
    memorySize: mCost,
    hashLength: 32,
    outputType: 'binary',
  });

  const keyCopy = new Uint8Array(derivedKey);
  const cryptoKey = await subtle.importKey('raw', keyCopy, { name: 'AES-GCM' }, false, ['decrypt']);

  try {
    const plaintext = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: headerBytes,
        tagLength: 128,
      },
      cryptoKey,
      ciphertext
    );
    return plaintext;
  } catch {
    throw new Error(
      'Decryption failed: wrong password or corrupted/tampered CVARENC1 file.'
    );
  }
}
