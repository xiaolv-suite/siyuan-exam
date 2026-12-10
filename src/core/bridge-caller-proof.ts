import {
  bindTrustedBridgeCaller,
  unbindTrustedBridgeCaller,
  type BridgeCallerProof,
} from "../libs/ecosystem-bridge-kit";

let examCallerProof: BridgeCallerProof | undefined;

export function initExamBridgeCallerProof(plugin: unknown): BridgeCallerProof | undefined {
  try {
    examCallerProof = bindTrustedBridgeCaller(plugin);
  } catch {
    examCallerProof = undefined;
  }
  return examCallerProof;
}

export function clearExamBridgeCallerProof(plugin: unknown): void {
  unbindTrustedBridgeCaller(plugin);
  examCallerProof = undefined;
}

export function getExamBridgeCallerProof(): BridgeCallerProof | undefined {
  return examCallerProof;
}
