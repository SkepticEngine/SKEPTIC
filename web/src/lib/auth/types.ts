/** What the app (server and client) may know about a signed-in user. */
export type Session = {
  /** Base58 wallet address proven by a signed message. */
  address: string;
  /** Unix seconds. */
  expiresAt: number;
};
