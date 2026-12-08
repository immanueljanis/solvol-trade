/** The error message of a signature that took too long. */
export const SIGN_TIMEOUT = "sign timeout";
/** How long the terminal waits for a signature: less than the about 60 s a desk transaction stays valid. */
export const SIGN_MS = 50_000;

/**
 * Asks the wallet to sign, and gives up after `ms` (SIGN_MS). A desk transaction expires about 60 s after the desk builds
 * it, so a later signature cannot land; the terminal stops waiting and frees its buttons. A signature that comes after
 * the timeout is ignored: nothing relays it.
 */
export function signWithin<T>(sign: Promise<T>, ms = SIGN_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(SIGN_TIMEOUT)), ms)));
  return Promise.race([sign, late]).finally(() => clearTimeout(timer));
}
