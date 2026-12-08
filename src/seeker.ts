export async function restoreWallet(): Promise<string | undefined> {
  return undefined;
}

export async function connectWallet(): Promise<string> {
  throw new Error('Open the Android development build on Seeker to connect its wallet.');
}

export async function disconnectWallet() {}

export async function prepareSolTransfer(_owner: string, _recipient: string, _amount: bigint): Promise<{ bytes: Uint8Array; minContextSlot: number }> {
  throw new Error('Open NecTrader on Seeker to send SOL.');
}

export async function sendSol(_transfer: { bytes: Uint8Array; minContextSlot: number }): Promise<string> {
  throw new Error('Open NecTrader on Seeker to send SOL.');
}
