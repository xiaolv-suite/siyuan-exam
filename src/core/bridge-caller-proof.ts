import {
  createBridgeCallerProofSession,
  type BridgeCallerProof,
  type BridgeCallerProofSession,
} from "../libs/ecosystem-bridge-kit";

let examCallerProofSession: BridgeCallerProofSession | null = null;
let examCallerProofPlugin: unknown;

export function initExamBridgeCallerProof(plugin: unknown): BridgeCallerProof | undefined {
  if (!examCallerProofSession || examCallerProofPlugin !== plugin) {
    examCallerProofSession?.dispose();
    examCallerProofPlugin = plugin;
    examCallerProofSession = createBridgeCallerProofSession(plugin, { source: "exam" });
  }
  return examCallerProofSession.ensureBound();
}

export function clearExamBridgeCallerProof(plugin: unknown): void {
  if (!examCallerProofSession) return;
  if (plugin === undefined || plugin === examCallerProofPlugin) {
    examCallerProofSession.dispose();
    examCallerProofSession = null;
    examCallerProofPlugin = undefined;
  }
}

export function getExamBridgeCallerProof(): BridgeCallerProof | undefined {
  return examCallerProofSession?.getProof();
}
