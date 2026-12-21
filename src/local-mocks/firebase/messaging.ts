// LOCAL MODE: stand-in for 'firebase/messaging'. Push notifications are disabled.
export type Messaging = Record<string, never>;
export const getMessaging = (_app?: unknown): Messaging => ({});
export const getToken = async (..._args: unknown[]) => null;
export const onMessage = (..._args: unknown[]) => () => {};
export const isSupported = async () => false;
