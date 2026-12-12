import AsyncStorage from '@react-native-async-storage/async-storage';
import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';
import { getTransferSolInstruction } from '@solana-program/system';
import {
  address, appendTransactionMessageInstruction, compileTransaction, createNoopSigner,
  createSolanaRpc, createTransactionMessage, getBase58Decoder, getBase64Decoder, getBase64Encoder,
  getTransactionDecoder, getTransactionEncoder, lamports, pipe, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, type TransactionMessageBytesBase64,
} from '@solana/kit';

let configuration: Promise<unknown> | undefined;

function configure() {
  return configuration ??= Promise.resolve(SeekerConnect.configure({
    // necflow.xyz publishes NecTrader's signing certificate (/.well-known/assetlinks.json), so wallets can verify the app.
    identity: { name: 'NecTrader', uri: 'https://www.necflow.xyz', icon: 'necflow-icon.png' },
    chain: 'solana:mainnet',
    // Unlocking a wallet with a PIN or fingerprint can take a while; do not give up on it after 30 seconds.
    associationTimeoutMs: 60_000,
  })).catch((error: unknown) => {
    configuration = undefined;
    throw error;
  });
}

// Wallets name mainnet a little differently (solana:mainnet, solana:mainnet-beta); any of them is fine.
const mainnet = (chain?: string) => !chain || /^solana:mainnet/.test(chain);
const codeOf = (error: unknown) => (error as { code?: string })?.code;
// The wallet did not open or dropped the session: start the next attempt from a clean slate.
const brokenSession = new Set(['association-failed', 'session-closed', 'wallet-error', 'not-configured']);

export async function restoreWallet() {
  await configure();
  const authorization = await SeekerConnect.restore();
  return authorization && mainnet(authorization.chain) ? authorization.accounts[0]?.address : undefined;
}

export async function connectWallet() {
  await configure();
  try {
    const authorization = await SeekerConnect.connect();
    const address = authorization.accounts[0]?.address;
    if (!address || !mainnet(authorization.chain)) throw new Error('Select a Solana mainnet account in your wallet.');
    return address;
  } catch (error) {
    // Forget a half-made connection, so the next tap opens the wallet again instead of reusing it.
    if (!['cancelled', 'authorization-declined', 'request-declined'].includes(codeOf(error) ?? ''))
      await SeekerConnect.disconnect().catch(() => {});
    throw error;
  }
}

/** A short, plain reason for a wallet failure. */
export function walletProblem(error: unknown) {
  const code = codeOf(error);
  if (code === 'cancelled' || code === 'request-declined' || code === 'authorization-declined') return 'You declined in your wallet.';
  if (code === 'association-failed') return 'Your wallet did not open in time. Tap again; NecTrader will reconnect.';
  if (code === 'session-closed') return 'Your wallet closed before approving. Tap again.';
  if (code === 'no-wallet-found') return 'Install a Solana wallet that supports Mobile Wallet Adapter, such as Phantom or Solflare.';
  const message = error instanceof Error && error.message ? error.message : 'Could not approve the swap.';
  return code === 'wallet-error' ? 'Your wallet said: ' + message : message;
}

/** Whether the wallet connection for this owner is gone and the app should ask to connect again. */
export async function walletLost(owner: string) {
  try {
    await configure();
    const authorization = await SeekerConnect.restore();
    return !authorization || authorization.accounts[0]?.address !== owner;
  } catch {
    return true;
  }
}

export async function disconnectWallet() {
  fresh = false;
  await configure();
  await SeekerConnect.disconnect();
}

async function walletFor(owner: string) {
  await configure();
  const authorization = await SeekerConnect.restore();
  if (!authorization || !mainnet(authorization.chain) || authorization.accounts[0]?.address !== owner)
    throw new Error('Reconnect your original wallet account to approve this transaction.');
  return authorization;
}

// A wallet can refuse to re-approve a saved connection (Phantom does when it cannot verify the app).
// Once it has refused, NecTrader connects fresh in the same wallet visit as each approval until the app restarts,
// so the wallet opens once per swap instead of twice.
let fresh = false;
const needsFresh = async () => fresh;
const rememberFresh = () => { fresh = true; };
void AsyncStorage.removeItem('nectrader:wallet:fresh-session').catch(() => {});
const refused = (error: unknown) => brokenSession.has(codeOf(error) ?? '') || codeOf(error) === 'authorization-declined';

// Failures that happen before the wallet could have sent anything: safe to ask again for a send.
const beforeSending = new Set(['authorization-declined', 'association-failed', 'not-configured']);

/** Runs one wallet request. If the saved session is refused or broken, reconnect and ask again in one wallet visit.
 * A request that sends (`sends`) is asked again only after failures that happen before the wallet could have sent it. */
async function inWallet<T>(owner: string, request: () => Promise<T>, freshRequest: () => Promise<T>, sends = false) {
  if (!(await needsFresh())) {
    try {
      return await request();
    } catch (error) {
      if (sends ? !beforeSending.has(codeOf(error) ?? '') : !refused(error)) throw error;
      if (codeOf(error) === 'authorization-declined') rememberFresh();
    }
  }
  await SeekerConnect.disconnect().catch(() => {});
  const result = await freshRequest();
  const again = await SeekerConnect.restore();
  // A sent transaction is already on its way; only a signature still waiting to be sent is refused here.
  if (!sends && again?.accounts[0]?.address !== owner)
    throw new Error('Your wallet signed with a different account. Switch back to ' + owner.slice(0, 4) + '…' + owner.slice(-4) + ' and try again.');
  return result;
}

function signWithWallet(owner: string, payload: Uint8Array) {
  return inWallet(owner,
    async () => (await SeekerConnect.signTransactions([payload]))[0],
    async () => (await SeekerConnect.transact([{ method: 'signTransactions', payloads: [payload] }]))[0][0]);
}

export async function signWalletSwap(owner: string, encoded: string) {
  const authorization = await walletFor(owner);
  if (!authorization.capabilities.supportedTransactionVersions.some(version => String(version) === '0'))
    throw new Error('Your wallet does not support versioned Solana swaps.');

  const bytes = getBase64Encoder().encode(encoded);
  const decoder = getTransactionDecoder();
  const before = decoder.decode(bytes);
  const signer = address(owner);
  if (!Object.hasOwn(before.signatures, signer) || before.signatures[signer] !== null)
    throw new Error('The swap does not request approval from your connected account.');

  const signed = await signWithWallet(owner, new Uint8Array(bytes));
  if (!signed) throw new Error('The wallet did not return a signed swap.');
  const after = decoder.decode(signed);
  const signature = after.signatures[signer];
  if (!signature?.some(byte => byte !== 0)) throw new Error('The wallet did not return a signed swap.');
  const sameBytes = (first: ArrayLike<number>, second?: ArrayLike<number> | null) =>
    Boolean(second && first.length === second.length && Array.from(first).every((byte, index) => byte === second[index]));
  const unchanged = sameBytes(before.messageBytes, after.messageBytes) &&
    Object.entries(before.signatures).every(([key, original]) => !original || sameBytes(original, after.signatures[address(key)]));
  // Phantom adds safety checks when it signs. A swap only the trader signs can still be sent as the wallet signed it;
  // NecFlow then checks on Solana that it moved exactly the quoted tokens. A co-signed swap cannot be changed.
  const alone = (signatures: object) => Object.keys(signatures).length === 1 && Object.keys(signatures)[0] === signer;
  if (!unchanged && !(alone(before.signatures) && alone(after.signatures)))
    throw new Error('Your wallet changed the swap before signing, so NecTrader did not send it. Tap again for a fresh quote.');
  return { signed: getBase64Decoder().decode(signed), changed: !unchanged };
}

/** Whether the wallet must sign and send this swap itself: only the trader signs it and the wallet cannot sign alone.
 * Phantom opens no approval for sign-and-send requests, so wallets that can sign alone (Phantom, Solflare) sign, and
 * NecFlow sends what they signed. */
export async function walletCanSend(owner: string, encoded: string) {
  const authorization = await walletFor(owner);
  const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(encoded));
  const signers = Object.keys(transaction.signatures);
  const signsAlone = (authorization.capabilities.features ?? []).includes('solana:signTransactions');
  return !signsAlone && signers.length === 1 && signers[0] === owner;
}

/** The wallet signs and sends the swap itself (wallets such as Phantom add safety instructions when they sign).
 * Returns the transaction signature; NecFlow then confirms it on Solana. */
export async function sendWalletSwap(owner: string, encoded: string) {
  const authorization = await walletFor(owner);
  if (!authorization.capabilities.supportedTransactionVersions.some(version => String(version) === '0'))
    throw new Error('Your wallet does not support versioned Solana swaps.');
  const bytes = new Uint8Array(getBase64Encoder().encode(encoded));
  const options = { commitment: 'confirmed' } as const;
  const [signature] = await inWallet(owner,
    () => SeekerConnect.signAndSendTransactions([bytes], options),
    async () => (await SeekerConnect.transact([{ method: 'signAndSendTransactions', payloads: [bytes], options }]))[0], true);
  if (!signature || signature.length !== 64) throw new Error('The wallet returned no transaction signature.');
  return getBase58Decoder().decode(signature);
}

export async function prepareSolTransfer(owner: string, recipient: string, amount: bigint) {
  await walletFor(owner);

  const payer = createNoopSigner(address(owner));
  const rpc = createSolanaRpc(process.env.EXPO_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com');
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 12000);
  try {
    const { value: blockhash, context } = await rpc.getLatestBlockhash({ commitment: 'confirmed' })
      .send({ abortSignal: timeout.signal });
    const transfer = getTransferSolInstruction({ source: payer, destination: address(recipient), amount: lamports(amount) });
    const message = pipe(
      createTransactionMessage({ version: 'legacy' }),
      tx => setTransactionMessageFeePayerSigner(payer, tx),
      tx => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
      tx => appendTransactionMessageInstruction(transfer, tx),
    );
    const transaction = compileTransaction(message);
    const encodedMessage = getBase64Decoder().decode(transaction.messageBytes) as TransactionMessageBytesBase64;
    const config = { commitment: 'confirmed', minContextSlot: context.slot } as const;
    const [balance, fee] = await Promise.all([
      rpc.getBalance(payer.address, config).send({ abortSignal: timeout.signal }),
      rpc.getFeeForMessage(encodedMessage, config).send({ abortSignal: timeout.signal }),
    ]);
    if (fee.value === null) throw new Error('The transfer expired. Review it again.');
    if (balance.value < amount + fee.value) throw new Error('Your balance does not cover this amount plus the network fee.');

    return {
      bytes: new Uint8Array(getTransactionEncoder().encode(transaction)),
      minContextSlot: Number(context.slot),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendSol(owner: string, transfer: { bytes: Uint8Array; minContextSlot: number }) {
  const options = { commitment: 'confirmed', minContextSlot: transfer.minContextSlot } as const;
  const [signature] = await inWallet(owner,
    () => SeekerConnect.signAndSendTransactions([transfer.bytes], options),
    async () => (await SeekerConnect.transact([{ method: 'signAndSendTransactions', payloads: [transfer.bytes], options }]))[0], true);
  if (!signature || signature.length !== 64) throw new Error('The wallet returned no transaction signature.');
  return getBase58Decoder().decode(signature);
}
