import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';
import { getTransferSolInstruction } from '@solana-program/system';
import {
  address, appendTransactionMessageInstruction, compileTransaction, createNoopSigner,
  createSolanaRpc, createTransactionMessage, getBase58Decoder, getBase64Decoder,
  getTransactionEncoder, lamports, pipe, setTransactionMessageFeePayerSigner,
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

export async function prepareSolTransfer(owner: string, recipient: string, amount: bigint) {
  await configure();
  const authorization = await SeekerConnect.restore();
  if (authorization?.chain !== 'solana:mainnet' || authorization.accounts[0]?.address !== owner)
    throw new Error('Reconnect the wallet to send SOL.');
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
