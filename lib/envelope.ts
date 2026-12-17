import { z } from 'zod';
const base64 = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const envelope = z
  .object({
    format: z.literal('aesrun/v1'),
    workspaceId: z.uuid(),
    runId: z.string().min(1).max(160),
    createdAt: z.iso.datetime(),
    kdf: z
      .object({
        name: z.literal('PBKDF2-SHA256'),
        iterations: z.literal(310_000),
        salt: base64.length(24),
      })
      .strict(),
    wrappedKey: z
      .object({ nonce: base64.length(16), ciphertext: base64.length(64) })
      .strict(),
    payload: z
      .object({
        nonce: base64.length(16),
        ciphertext: base64,
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        compressed: z.literal(true),
      })
      .strict(),
  })
  .strict();
