# Groth16 credit proofs

The verifier supports native BN254 Groth16 proofs through Soroban. The existing Ed25519 provider attestation entry point remains available. Both entry points record the same credit tier data and share the spent-nullifier registry.

## Approve and register a verification key

1. Deploy the verifier and the TrustLend multisig contract. The verifier admin calls `set_groth16_multisig` with the multisig contract address. This link can be set once and requires a multisig threshold of at least two.
2. Use `groth16_key_hash` to obtain the SHA-256 hash of the verification key's Soroban ScVal XDR. Submit a multisig `SetGroth16KeyApproval(verifier, key_hash, true)` proposal. The multisig requires approvals from at least two current signers and enforces any higher configured threshold.
3. After the proposal executes, use `register_groth16_key` to upload the matching key. To remove a key, execute a new proposal with `approved = false`. Existing verification records remain usable after revocation.

The key contains `alpha`, `beta`, `gamma`, `delta` and three ordered G1 input coefficients `ic0`, `ic1` and `ic2`. Use the Soroban host's uncompressed Ethereum point encodings. Encode G1 as the concatenated 32-byte big-endian coordinates `x || y`. Encode G2 as `x_imaginary || x_real || y_imaginary || y_real`, with four 32-byte big-endian components.

## Circuit and client integration

The circuit has two public BN254 field inputs in order `digest_hi`, `digest_lo`. They are the two unsigned big-endian 128-bit limbs of SHA-256 over the Soroban ScVal XDR of the version-1 statement. The statement contains the network ID, verifier address, borrower address, and claim. The claim contains the approved key hash, nullifier, expiry ledger timestamp, minimum score threshold and target tier. The client can simulate `groth16_public_inputs` to obtain the limbs.

The circuit must constrain both limbs to the digest of the exact statement and prove the underlying credit claim against authentic inputs. It must also constrain its nullifier derivation so that a prover cannot choose a fresh nullifier for the same credit claim. A circuit can use Poseidon for this derivation and expose the resulting commitment as the 32-byte nullifier bound by the statement. The contract enforces nullifier uniqueness and expiry, and derives the statement from the authenticated borrower and the current network and verifier.

Use `verifyGroth16CreditProof` in `lib/contracts/zk-credit-verifier.ts` to submit the claim and the uncompressed proof points `a` (G1), `b` (G2) and `c` (G1). A production credit circuit, prover and verification key must be supplied before enabling this path. The tests use an algebraic pairing fixture with public multipliers.
