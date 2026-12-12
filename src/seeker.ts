export async function restoreWallet(): Promise<string | undefined> {
  return undefined;
}

export async function connectWallet(): Promise<string> {
  throw new Error('Open NecTrader on Android to connect your wallet.');
}

export async function signWalletSwap(_owner: string, _encoded: string): Promise<{ signed: string; changed: boolean }> {
  throw new Error('Open NecTrader on Android to approve a swap.');
}

export async function disconnectWallet() {}

export async function walletCanSend(_owner: string, _encoded: string) {
  return false;
}

export async function sendWalletSwap(_owner: string, _encoded: string): Promise<string> {
  throw new Error('Open NecTrader on Android to approve a swap.');
}

export async function prepareSolTransfer(_owner: string, _recipient: string, _amount: bigint): Promise<{ bytes: Uint8Array; minContextSlot: number }> {
  throw new Error('Open NecTrader on Seeker to send SOL.');
}

export async function sendSol(_owner: string, _transfer: { bytes: Uint8Array; minContextSlot: number }): Promise<string> {
  throw new Error('Open NecTrader on Seeker to send SOL.');
}

export function walletProblem(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Could not approve the swap.';
}

export async function walletLost(_owner: string) {
  return false;
}
