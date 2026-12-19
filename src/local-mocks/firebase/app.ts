// LOCAL MODE: stand-in for 'firebase/app'. No network, no database.
export type FirebaseApp = { name: string; options: Record<string, unknown> };

const apps: FirebaseApp[] = [];

export function initializeApp(options: Record<string, unknown> = {}, name = '[DEFAULT]'): FirebaseApp {
  const existing = apps.find((a) => a.name === name);
  if (existing) return existing;
  const app = { name, options };
  apps.push(app);
  return app;
}

export function getApps(): FirebaseApp[] {
  return apps;
}

export function getApp(name = '[DEFAULT]'): FirebaseApp {
  return apps.find((a) => a.name === name) ?? initializeApp({}, name);
}
