#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${DIR}/.native_test_bin"
trap 'rm -f "${OUT}"' EXIT

clang++ -std=c++17 -Wall -Wextra -Werror \
  -I"${DIR}/include" \
  -I"${DIR}/test/unity_shim" \
  "${DIR}/src/calibration.cpp" \
  "${DIR}/src/mqtt_queue.cpp" \
  "${DIR}/src/protocol.cpp" \
  "${DIR}/src/safety_fsm.cpp" \
  "${DIR}/test/test_native/test_main.cpp" \
  -o "${OUT}"

"${OUT}"
