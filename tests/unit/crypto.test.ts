import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptCvarenc1, isCvarenc1Bytes, parseCvarenc1Header } from '../../src/lib/crypto';
import { GeneratedFixtures, generateCohortFixtures } from './fixturesHelper';

describe('CVARENC1 client-side decryption', () => {
  let fixtures: GeneratedFixtures | undefined;
  let encBytes: Uint8Array;
  let plainBytes: Uint8Array;

  beforeAll(() => {
    fixtures = generateCohortFixtures();
    encBytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures.encOutDir, 'FAM1.candidates.parquet.enc'))
    );
    plainBytes = new Uint8Array(
      fs.readFileSync(path.join(fixtures.plainOutDir, 'FAM1.candidates.parquet'))
    );
  });

  afterAll(() => {
    if (fixtures?.workDir) {
      fs.rmSync(fixtures.workDir, { recursive: true, force: true });
    }
  });

  it('detects CVARENC1 magic and parses 48-byte header bounds', () => {
    expect(isCvarenc1Bytes(encBytes)).toBe(true);
    expect(isCvarenc1Bytes(plainBytes)).toBe(false);

    const header = parseCvarenc1Header(encBytes);
    expect(header.mCost).toBe(65536);
    expect(header.tCost).toBe(3);
    expect(header.pCost).toBe(1);
    expect(header.salt.byteLength).toBe(16);
    expect(header.nonce.byteLength).toBe(12);
    expect(header.headerBytes.byteLength).toBe(48);
  });

  it('decrypts real cohort_analysis .parquet.enc to valid Parquet bytes', async () => {
    const decrypted = await decryptCvarenc1(encBytes, fixtures!.password);
    const out = new Uint8Array(decrypted);
    // Parquet files start and end with PAR1
    expect(String.fromCharCode(...out.subarray(0, 4))).toBe('PAR1');
    expect(String.fromCharCode(...out.subarray(out.length - 4))).toBe('PAR1');
    expect(out.byteLength).toBe(plainBytes.byteLength);
  });

  it('rejects wrong password without returning partial data', async () => {
    await expect(decryptCvarenc1(encBytes, 'WrongPassword!')).rejects.toThrow(/Decryption failed/i);
  });

  it('rejects empty password', async () => {
    await expect(decryptCvarenc1(encBytes, '')).rejects.toThrow(/Password is required/i);
  });

  it('rejects 1-bit tamper in 48-byte AAD header (salt/nonce/cost)', async () => {
    const tamperedHeader = new Uint8Array(encBytes);
    tamperedHeader[25] ^= 0x01; // flip 1 bit in salt inside 48B AAD
    await expect(decryptCvarenc1(tamperedHeader, fixtures!.password)).rejects.toThrow(
      /Decryption failed/i
    );
  });

  it('rejects 1-bit tamper in ciphertext', async () => {
    const tamperedCt = new Uint8Array(encBytes);
    tamperedCt[tamperedCt.length - 5] ^= 0x01;
    await expect(decryptCvarenc1(tamperedCt, fixtures!.password)).rejects.toThrow(
      /Decryption failed/i
    );
  });

  it('rejects invalid header parameter bounds and truncated files', () => {
    const badMagic = new Uint8Array(encBytes);
    badMagic[0] = 0x58;
    expect(() => parseCvarenc1Header(badMagic)).toThrow(/magic/i);

    expect(() => parseCvarenc1Header(encBytes.subarray(0, 50))).toThrow(/Corrupted CVARENC1/i);

    const badP = new Uint8Array(encBytes);
    new DataView(badP.buffer).setUint32(16, 128, true); // p_cost = 128 > 64
    expect(() => parseCvarenc1Header(badP)).toThrow(/p_cost/i);
  });
});
