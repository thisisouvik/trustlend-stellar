/**
 * lib/contracts/zk-credit-verifier.ts
 *
 * TypeScript client for the ZkCreditVerifierContract. Read functions run as
 * simulations; writes are signed by the connected wallet.
 * Both paths use the shared Stellar SDK RPC executor.
 */

import {
  simulateContractCall,
  callContract,
  addressToScVal,
  stringToScVal,
  bytesToScVal,
  structToScVal,
  u32ToScVal,
  u64ToScVal,
} from "@/lib/stellar/soroban";

export const CONTRACT_ID = process.env.NEXT_PUBLIC_ZK_CREDIT_VERIFIER_CONTRACT_ID ?? "";

export function isConfigured(): boolean {
  return CONTRACT_ID.length > 0;
}

function requireContract(): string {
  if (!CONTRACT_ID) throw new Error("NEXT_PUBLIC_ZK_CREDIT_VERIFIER_CONTRACT_ID is not configured");
  return CONTRACT_ID;
}

const read = async (method: string, args: Parameters<typeof simulateContractCall>[0]["args"], callerAddress: string) =>
  simulateContractCall({ contractId: requireContract(), method, args, callerAddress });


const toBig = (v: unknown): bigint => (typeof v === "bigint" ? v : BigInt(String(v ?? 0)));

export interface ZkVerificationRecord {
  borrower: string;
  providerId: string;
  verifiedAt: bigint;
  [key: string]: unknown;
}

export async function isProviderRegistered(providerId: string, caller: string): Promise<boolean> {
  return Boolean(await read("is_provider_registered", [stringToScVal(providerId)], caller));
}

function decodeRecord(value: unknown, borrower: string): ZkVerificationRecord {
  const r = value as Record<string, unknown>;
  return {
    ...r,
    borrower: String(r.borrower ?? borrower),
    providerId: String(r.provider_id ?? ""),
    verifiedAt: toBig(r.verified_at ?? r.timestamp),
  };
}

export async function getBorrowerRecord(borrower: string, caller: string): Promise<ZkVerificationRecord> {
  return decodeRecord(await read("get_borrower_record", [addressToScVal(borrower)], caller), borrower);
}

export async function getTotalVerifications(caller: string): Promise<number> {
  return Number(await read("get_total_verifications", [], caller));
}

export interface Groth16CreditClaim {
  keyHash: Uint8Array;
  nullifier: Uint8Array;
  minScoreThreshold: number;
  targetTier: number;
  expiration: bigint;
}

/** Uncompressed Ethereum encoding. G1 points are 64 bytes and G2 points are 128. */
export interface Groth16Proof {
  a: Uint8Array;
  b: Uint8Array;
  c: Uint8Array;
}

export interface Groth16VerificationKey {
  alpha: Uint8Array;
  beta: Uint8Array;
  gamma: Uint8Array;
  delta: Uint8Array;
  ic0: Uint8Array;
  ic1: Uint8Array;
  ic2: Uint8Array;
}

function fixedBytes(value: Uint8Array, length: number, field: string) {
  if (value.length !== length) throw new Error(`${field} must contain ${length} bytes`);
  return bytesToScVal(value);
}

function encodeClaim(claim: Groth16CreditClaim) {
  return structToScVal({
    key_hash: fixedBytes(claim.keyHash, 32, "keyHash"),
    nullifier: fixedBytes(claim.nullifier, 32, "nullifier"),
    min_score_threshold: u32ToScVal(claim.minScoreThreshold),
    target_tier: u32ToScVal(claim.targetTier),
    expiration: u64ToScVal(claim.expiration),
  });
}

function encodeKey(key: Groth16VerificationKey) {
  return structToScVal({
    alpha: fixedBytes(key.alpha, 64, "alpha"),
    beta: fixedBytes(key.beta, 128, "beta"),
    gamma: fixedBytes(key.gamma, 128, "gamma"),
    delta: fixedBytes(key.delta, 128, "delta"),
    ic0: fixedBytes(key.ic0, 64, "ic0"),
    ic1: fixedBytes(key.ic1, 64, "ic1"),
    ic2: fixedBytes(key.ic2, 64, "ic2"),
  });
}

function decodeKeyHash(value: unknown): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new Error("Verifier returned an invalid Groth16 key hash");
  }
  return value;
}

export async function getGroth16KeyHash(key: Groth16VerificationKey, caller: string): Promise<Uint8Array> {
  return decodeKeyHash(await read("groth16_key_hash", [encodeKey(key)], caller));
}

export async function registerGroth16Key(key: Groth16VerificationKey, caller: string): Promise<Uint8Array> {
  return decodeKeyHash(await callContract({
    contractId: requireContract(),
    method: "register_groth16_key",
    args: [encodeKey(key)],
    callerAddress: caller,
  }));
}

export async function getGroth16PublicInputs(
  borrower: string,
  claim: Groth16CreditClaim,
  caller: string,
): Promise<readonly [bigint, bigint]> {
  const result = await read("groth16_public_inputs", [addressToScVal(borrower), encodeClaim(claim)], caller);
  const inputs = result as { digest_hi?: unknown; digest_lo?: unknown } | null;
  if (typeof inputs?.digest_hi !== "bigint" || typeof inputs.digest_lo !== "bigint") {
    throw new Error("Verifier returned invalid Groth16 public inputs");
  }
  return [inputs.digest_hi, inputs.digest_lo];
}

export async function verifyGroth16CreditProof(
  borrower: string,
  claim: Groth16CreditClaim,
  proof: Groth16Proof,
): Promise<ZkVerificationRecord> {
  const encodedProof = structToScVal({
    a: fixedBytes(proof.a, 64, "proof.a"),
    b: fixedBytes(proof.b, 128, "proof.b"),
    c: fixedBytes(proof.c, 64, "proof.c"),
  });
  const result = await callContract({
    contractId: requireContract(),
    method: "verify_groth16_credit_proof",
    args: [addressToScVal(borrower), encodeClaim(claim), encodedProof],
    callerAddress: borrower,
  });
  return decodeRecord(result, borrower);
}
