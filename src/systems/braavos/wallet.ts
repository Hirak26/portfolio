// Talking to a visitor's own wallet, if the browser has one.
//
// A wallet is a browser extension that keeps keys and signs with them when a
// page asks and its owner agrees. The page never sees a key. Wallets make
// themselves known in two ways: the newer answers a question put as an event
// (EIP-6963), which lets several wallets live side by side; the older simply
// sits at `window.ethereum`. Either way, it is asked through one method,
// `request` (EIP-1193).
//
// This page asks a wallet for two things only: which address to sign with,
// and a signature of a few plain words. It never asks for a transaction.

import { hex, utf8 } from './bytes';

export interface Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface Wallet {
  name: string;
  provider: Provider;
}

type Announcement = Event & { detail?: { info?: { name?: unknown; uuid?: unknown }; provider?: unknown } };

const isProvider = (value: unknown): value is Provider => typeof value === 'object' && value !== null && typeof (value as Provider).request === 'function';

/** Ask the wallets in this browser to make themselves known, and wait a moment for them to answer. */
export function findWallets(target: EventTarget & { ethereum?: unknown }, wait = 250): Promise<Wallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, Wallet>();
    const heard = (event: Event) => {
      const { detail } = event as Announcement;
      if (!detail || !isProvider(detail.provider)) return;
      // (A wallet's name is shown as text and cut short; nothing else it says about itself is used.)
      const name = typeof detail.info?.name === 'string' && detail.info.name.trim() ? detail.info.name.trim().slice(0, 40) : 'A wallet';
      found.set(typeof detail.info?.uuid === 'string' ? detail.info.uuid : name, { name, provider: detail.provider });
    };
    target.addEventListener('eip6963:announceProvider', heard);
    target.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      target.removeEventListener('eip6963:announceProvider', heard);
      const wallets = [...found.values()];
      // An older wallet that announced nothing.
      if (wallets.length === 0 && isProvider(target.ethereum)) wallets.push({ name: 'Your browser’s wallet', provider: target.ethereum });
      resolve(wallets);
    }, wait);
  });
}

export class Declined extends Error {}

/** Have a wallet sign some words. Its owner is asked twice by the wallet itself: to show an address, and to sign. */
export async function signWith(wallet: Wallet, words: string): Promise<{ address: string; signature: string }> {
  try {
    const accounts = await wallet.provider.request({ method: 'eth_requestAccounts' });
    const address = Array.isArray(accounts) ? accounts[0] : undefined;
    if (typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error('The wallet gave no address');
    const signature = await wallet.provider.request({ method: 'personal_sign', params: [`0x${hex(utf8(words))}`, address] });
    if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) throw new Error('The wallet gave back something that is not a signature');
    return { address, signature };
  } catch (error) {
    // 4001 is the code every wallet uses when its owner says no.
    if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 4001) throw new Declined('You declined in the wallet. Nothing was signed.');
    throw error instanceof Error ? error : new Error('The wallet could not sign');
  }
}
