// LOCAL MODE: stand-in for 'firebase/analytics'. Does nothing.
export const isSupported = async () => false;
export const getAnalytics = (_app?: unknown) => ({});
export const logEvent = (..._args: unknown[]) => {};
