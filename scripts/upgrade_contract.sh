#!/usr/bin/env bash
# Usage: ./scripts/upgrade_contract.sh <CONTRACT_CRATE> <CONTRACT_ID_OR_ENV_VAR> <ADMIN_SOURCE>

set -euo pipefail

if [[ $# -ne 3 ]]; then
    echo "Usage: $0 <CONTRACT_CRATE> <CONTRACT_ID_OR_ENV_VAR> <ADMIN_SOURCE>" >&2
    exit 1
fi

CRATE=${1//-/_}
CONTRACT_ID_VAR=$2
ADMIN_SOURCE=$3
NETWORK="${NETWORK:-testnet}"
CONTRACTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../contracts" && pwd)"

if [[ "$CRATE" == "multisig_admin" ]]; then
    echo "Upgrade multisig_admin through an approved self-upgrade proposal." >&2
    exit 1
fi

if [[ ! "$CRATE" =~ ^[a-z][a-z_0-9]*$ || ! -f "$CONTRACTS_DIR/$CRATE/Cargo.toml" ]]; then
    echo "Unknown contract crate: $1" >&2
    exit 1
fi

if [[ "$CONTRACT_ID_VAR" =~ ^C[A-Z2-7]{55}$ ]]; then
    CONTRACT_ID=$CONTRACT_ID_VAR
elif [[ "$CONTRACT_ID_VAR" =~ ^[a-zA-Z_][a-zA-Z_0-9]*$ ]]; then
    CONTRACT_ID=${!CONTRACT_ID_VAR:-}
else
    CONTRACT_ID=
fi

if [[ -z "$CONTRACT_ID" ]]; then
    echo "Could not determine the contract ID for $CONTRACT_ID_VAR." >&2
    exit 1
fi

if ! command -v stellar >/dev/null; then
    echo "Stellar CLI 30 or newer is required." >&2
    exit 1
fi
VERSION=$(stellar --version)
if [[ ! "$VERSION" =~ ^stellar[[:space:]]+([0-9]+)\. ]] || (( BASH_REMATCH[1] < 30 )); then
    echo "Stellar CLI 30 or newer is required." >&2
    exit 1
fi

WASM_DIR=$(mktemp -d)
trap 'rm -r -- "$WASM_DIR"' EXIT

echo "Building optimized $CRATE Wasm for wasm32v1-none..."
(
    cd "$CONTRACTS_DIR"
    stellar contract build --manifest-path "$CRATE/Cargo.toml" --locked --optimize --out-dir "$WASM_DIR"
)

ADMIN_ADDRESS=$(stellar keys address "$ADMIN_SOURCE")
WASM_HASH=$(stellar contract upload \
    --wasm "$WASM_DIR/$CRATE.wasm" \
    --source "$ADMIN_SOURCE" \
    --network "$NETWORK")

stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source "$ADMIN_SOURCE" \
    --network "$NETWORK" \
    -- \
    upgrade \
    --caller "$ADMIN_ADDRESS" \
    --new_wasm_hash "$WASM_HASH"

echo "Upgraded $CRATE to Wasm $WASM_HASH on $NETWORK."
