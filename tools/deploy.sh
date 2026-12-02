#!/bin/sh
# Deploys Pocketpilot: the demo token and vault on Base Sepolia, the reactor on Reactive Lasna.
# The vault trusts the reactor and the reactor watches the vault, so both addresses are computed from the
# deployer's nonces before anything is sent, and each deployment is checked against its prediction.
#
# Requires EVM_DEPLOYER_ADDRESS and EVM_DEPLOYER_PRIVATE_KEY in the environment (see .env.example),
# Base Sepolia ETH for gas and callback fees, and lREACT on Lasna for the reactor.
set -e
cd "$(dirname "$0")/.."

: "${EVM_DEPLOYER_ADDRESS:?EVM_DEPLOYER_ADDRESS is not set}"
: "${EVM_DEPLOYER_PRIVATE_KEY:?EVM_DEPLOYER_PRIVATE_KEY is not set}"

BASE_SEPOLIA_RPC_URL="${BASE_SEPOLIA_RPC_URL:-https://sepolia.base.org}"
LASNA_RPC_URL="${LASNA_RPC_URL:-https://lasna-rpc.rnk.dev/}"
BASE_SEPOLIA_CHAIN_ID=84532
LASNA_CHAIN_ID=5318007
BASE_SEPOLIA_CALLBACK_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585
REACTOR_FUNDING="${REACTOR_FUNDING:-2ether}"
VAULT_CALLBACK_FUNDING="${VAULT_CALLBACK_FUNDING:-0.005ether}"

predict_address() {
  cast compute-address "$EVM_DEPLOYER_ADDRESS" --nonce "$1" | awk '{print $NF}'
}

deploy() {
  contract_path="$1"; rpc_url="$2"; expected_address="$3"; shift 3
  output=$(forge create "$contract_path" --broadcast --rpc-url "$rpc_url" \
    --private-key "$EVM_DEPLOYER_PRIVATE_KEY" "$@")
  echo "$output" >&2
  last_deploy_hash=$(echo "$output" | awk '/Transaction hash:/ {print $NF}')
  echo "$output" | grep -q "Deployed to: $expected_address" \
    || { echo "$contract_path deployed to an unexpected address, expected $expected_address" >&2; exit 1; }
}

base_nonce=$(cast nonce "$EVM_DEPLOYER_ADDRESS" --rpc-url "$BASE_SEPOLIA_RPC_URL")
lasna_nonce=$(cast nonce "$EVM_DEPLOYER_ADDRESS" --rpc-url "$LASNA_RPC_URL")
token_address=$(predict_address "$base_nonce")
vault_address=$(predict_address $((base_nonce + 1)))
reactor_address=$(predict_address "$lasna_nonce")
echo "expected token $token_address, vault $vault_address on Base Sepolia; reactor $reactor_address on Lasna"

deploy src/PilotDemoToken.sol:PilotDemoToken "$BASE_SEPOLIA_RPC_URL" "$token_address"

deploy src/PilotVault.sol:PilotVault "$BASE_SEPOLIA_RPC_URL" "$vault_address" \
  --value "$VAULT_CALLBACK_FUNDING" \
  --constructor-args "$BASE_SEPOLIA_CALLBACK_PROXY" "$reactor_address" "[$token_address]"
vault_deploy_hash="$last_deploy_hash"

deploy src/PilotReactor.sol:PilotReactor "$LASNA_RPC_URL" "$reactor_address" \
  --value "$REACTOR_FUNDING" \
  --constructor-args "$BASE_SEPOLIA_CHAIN_ID" "$vault_address" "[$token_address]"

mkdir -p deployments
cat > deployments/addresses.json <<JSON
{
  "baseSepolia": { "chainId": $BASE_SEPOLIA_CHAIN_ID, "vault": "$vault_address", "token": "$token_address", "callbackProxy": "$BASE_SEPOLIA_CALLBACK_PROXY" },
  "lasna": { "chainId": $LASNA_CHAIN_ID, "reactor": "$reactor_address" }
}
JSON
cat > web/src/lib/deployments.json <<JSON
{
  "deployed": true,
  "vault": "$vault_address",
  "token": "$token_address",
  "reactor": "$reactor_address",
  "vaultDeployBlock": $(cast receipt "$vault_deploy_hash" --rpc-url "$BASE_SEPOLIA_RPC_URL" blockNumber)
}
JSON
echo "wrote deployments/addresses.json and web/src/lib/deployments.json"
