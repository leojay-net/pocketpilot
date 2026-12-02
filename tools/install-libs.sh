#!/bin/sh
# Installs the Solidity dependencies at the exact revisions this project was built and tested against.
set -e
cd "$(dirname "$0")/.."
mkdir -p lib
if [ ! -d lib/reactive-lib-omni ]; then
  git clone -q https://github.com/Reactive-Network/reactive-lib-omni.git lib/reactive-lib-omni
  git -C lib/reactive-lib-omni checkout -q 3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8
fi
if [ ! -d lib/openzeppelin-contracts ]; then
  git clone -q --depth 1 --branch v5.7.0 https://github.com/OpenZeppelin/openzeppelin-contracts.git lib/openzeppelin-contracts
fi
if [ ! -d lib/forge-std ]; then
  git clone -q --depth 1 --branch v1.17.0 https://github.com/foundry-rs/forge-std.git lib/forge-std
fi
echo "dependencies installed"
