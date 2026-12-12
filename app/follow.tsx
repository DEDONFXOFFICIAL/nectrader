import { Redirect, useLocalSearchParams } from 'expo-router';

/** nektrader://follow?from=<mint>&to=<mint>, opened by scanning the NecFlow QR code: hand the tokens to the home screen. */
export default function FollowLink() {
  const { from, to, watch } = useLocalSearchParams<{ from?: string; to?: string; watch?: string }>();
  return <Redirect href={{ pathname: '/', params: { ...(from ? { from } : {}), ...(to ? { to } : {}), ...(watch === '1' ? { watch } : {}) } }} />;
}
