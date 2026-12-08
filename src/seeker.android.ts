import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';

let configuration: Promise<unknown> | undefined;

function configure() {
  return configuration ??= Promise.resolve(SeekerConnect.configure({
    identity: { name: 'Nek Trader', uri: 'https://necflow.vercel.app' },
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
