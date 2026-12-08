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
    identity: { name: 'NecTrader', uri: 'https://necflow.vercel.app' },
    chain: 'solana:mainnet',
  })).catch((error: unknown) => {
    configuration = undefined;
    throw error;
  });
}

export async function restoreWallet() {
  await configure();
  const authorization = await SeekerConnect.restore();
  return authorization?.chain === 'solana:mainnet' ? authorization.accounts[0]?.address : undefined;
}

export async function connectWallet() {
  await configure();
  const authorization = await SeekerConnect.connect();
  const address = authorization.accounts[0]?.address;
  if (!address || authorization.chain !== 'solana:mainnet') throw new Error('Select a Solana mainnet account.');
  return address;
}

export async function disconnectWallet() {
  await configure();
  await SeekerConnect.disconnect();
}

async function walletFor(owner: string) {
  await configure();
  const authorization = await SeekerConnect.restore();
  if (authorization?.chain !== 'solana:mainnet' || authorization.accounts[0]?.address !== owner)
    throw new Error('Reconnect your original wallet account to approve this transaction.');
  return authorization;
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

  const [signed] = await SeekerConnect.signTransactions([new Uint8Array(bytes)]);
  if (!signed) throw new Error('The wallet did not return a signed swap.');
  const after = decoder.decode(signed);
  const signature = after.signatures[signer];
  const sameBytes = (first: ArrayLike<number>, second?: ArrayLike<number> | null) =>
    Boolean(second && first.length === second.length && Array.from(first).every((byte, index) => byte === second[index]));
  if (!signature?.some(byte => byte !== 0) || !sameBytes(before.messageBytes, after.messageBytes) ||
      Object.entries(before.signatures).some(([key, original]) => original && !sameBytes(original, after.signatures[address(key)])))
    throw new Error('The wallet returned a swap that differs from the reviewed quote.');
  return getBase64Decoder().decode(signed);
}

export async function prepareSolTransfer(owner: string, recipient: string, amount: bigint) {
  const authorization = await walletFor(owner);
  if (!authorization.capabilities.supportsSignAndSendTransactions)
    throw new Error('This wallet does not support sending from NecTrader.');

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

export async function sendSol(transfer: { bytes: Uint8Array; minContextSlot: number }) {
  const [signature] = await SeekerConnect.signAndSendTransactions([transfer.bytes], {
    commitment: 'confirmed', minContextSlot: transfer.minContextSlot,
  });
  if (!signature || signature.length !== 64) throw new Error('The wallet returned no transaction signature.');
  return getBase58Decoder().decode(signature);
}
