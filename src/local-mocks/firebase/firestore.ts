// LOCAL MODE: stand-in for 'firebase/firestore'.
// Keeps all data in memory. In the browser it is also saved to localStorage, so it survives a page refresh.
// No database server is used.

export type DocumentData = Record<string, any>;
export type Unsubscribe = () => void;
export type Firestore = { type: 'firestore' };

const STORAGE_KEY = 'careerlens-local-db';
const isBrowser = typeof window !== 'undefined';

// ---------- Timestamp ----------
export class Timestamp {
  constructor(public seconds: number, public nanoseconds: number) {}
  static now() {
    return Timestamp.fromMillis(Date.now());
  }
  static fromDate(d: Date) {
    return Timestamp.fromMillis(d.getTime());
  }
  static fromMillis(ms: number) {
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6);
  }
  toMillis() {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }
  toDate() {
    return new Date(this.toMillis());
  }
  isEqual(o: Timestamp) {
    return o instanceof Timestamp && o.toMillis() === this.toMillis();
  }
  valueOf() {
    return String(this.toMillis()).padStart(15, '0');
  }
  toJSON() {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds };
  }
}

// ---------- Field value sentinels ----------
type Sentinel =
  | { __op: 'serverTimestamp' }
  | { __op: 'increment'; n: number }
  | { __op: 'arrayUnion'; items: any[] }
  | { __op: 'arrayRemove'; items: any[] }
  | { __op: 'delete' };
const isSentinel = (v: any): v is Sentinel => v && typeof v === 'object' && '__op' in v;

export const serverTimestamp = (): any => ({ __op: 'serverTimestamp' });
export const increment = (n: number): any => ({ __op: 'increment', n });
export const arrayUnion = (...items: any[]): any => ({ __op: 'arrayUnion', items });
export const arrayRemove = (...items: any[]): any => ({ __op: 'arrayRemove', items });
export const deleteField = (): any => ({ __op: 'delete' });

// ---------- Store ----------
const store: Map<string, DocumentData> = new Map();
const listeners: Set<() => void> = new Set();

function reviveValue(v: any): any {
  if (Array.isArray(v)) return v.map(reviveValue);
  if (v && typeof v === 'object') {
    if ('__ts' in v && Object.keys(v).length === 1) return Timestamp.fromMillis(v.__ts);
    const out: any = {};
    for (const [k, val] of Object.entries(v)) out[k] = reviveValue(val);
    return out;
  }
  return v;
}

function serializeValue(v: any): any {
  if (v instanceof Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (Array.isArray(v)) return v.map(serializeValue);
  if (v && typeof v === 'object') {
    const out: any = {};
    for (const [k, val] of Object.entries(v)) out[k] = serializeValue(val);
    return out;
  }
  return v;
}

if (isBrowser) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) for (const [k, v] of Object.entries(JSON.parse(raw))) store.set(k, reviveValue(v));
  } catch {}
}

function persistAndNotify() {
  if (isBrowser) {
    try {
      const obj: Record<string, any> = {};
      store.forEach((v, k) => (obj[k] = serializeValue(v)));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.error(e);
    }
  });
}

const autoId = () =>
  Array.from({ length: 20 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');

// ---------- References ----------
export type CollectionReference = { type: 'collection'; path: string; id: string };
export type DocumentReference = { type: 'document'; path: string; id: string; parent: CollectionReference };
type Constraint =
  | { kind: 'where'; field: string; op: string; value: any }
  | { kind: 'orderBy'; field: string; dir: 'asc' | 'desc' }
  | { kind: 'limit'; n: number }
  | { kind: 'limitToLast'; n: number }
  | { kind: 'startAfter'; value: any }
  | { kind: 'startAt'; value: any };
export type Query = { type: 'query'; collection: CollectionReference; constraints: Constraint[] };

const joinPath = (...parts: string[]) => parts.flatMap((p) => String(p).split('/')).filter(Boolean).join('/');
const makeCollection = (path: string): CollectionReference => ({ type: 'collection', path, id: path.split('/').pop()! });
const makeDoc = (path: string): DocumentReference => {
  const segs = path.split('/');
  return { type: 'document', path, id: segs[segs.length - 1], parent: makeCollection(segs.slice(0, -1).join('/')) };
};

export function getFirestore(_app?: unknown): Firestore {
  return { type: 'firestore' };
}
export const initializeFirestore = (_app?: unknown, _settings?: unknown) => getFirestore();

export function collection(parent: any, ...segments: string[]): CollectionReference {
  const base = parent && parent.type === 'document' ? parent.path : '';
  return makeCollection(joinPath(base, ...segments));
}

export function doc(parent: any, ...segments: string[]): DocumentReference {
  const base = parent && (parent.type === 'collection' || parent.type === 'document') ? parent.path : '';
  if (parent && parent.type === 'collection' && segments.length === 0) return makeDoc(joinPath(base, autoId()));
  return makeDoc(joinPath(base, ...segments));
}

export function query(col: CollectionReference | Query, ...constraints: Constraint[]): Query {
  if (col.type === 'query') return { ...col, constraints: [...col.constraints, ...constraints] };
  return { type: 'query', collection: col, constraints };
}
export const where = (field: string, op: string, value: any): Constraint => ({ kind: 'where', field, op, value });
export const orderBy = (field: string, dir: 'asc' | 'desc' = 'asc'): Constraint => ({ kind: 'orderBy', field, dir });
export const limit = (n: number): Constraint => ({ kind: 'limit', n });
export const limitToLast = (n: number): Constraint => ({ kind: 'limitToLast', n });
export const startAfter = (value: any): Constraint => ({ kind: 'startAfter', value });
export const startAt = (value: any): Constraint => ({ kind: 'startAt', value });

// ---------- Snapshots ----------
function getField(data: any, field: string) {
  return field.split('.').reduce((o, k) => (o == null ? undefined : o[k]), data);
}
function cmpVal(v: any) {
  if (v instanceof Timestamp) return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (v && typeof v === 'object' && 'seconds' in v) return v.seconds * 1000;
  return v;
}
function compare(a: any, b: any) {
  const x = cmpVal(a);
  const y = cmpVal(b);
  if (x === y) return 0;
  if (x === undefined || x === null) return -1;
  if (y === undefined || y === null) return 1;
  return x < y ? -1 : 1;
}

function cloneData(d: DocumentData) {
  return reviveValue(serializeValue(d));
}

function makeDocSnap(ref: DocumentReference) {
  const data = store.get(ref.path);
  return {
    id: ref.id,
    ref,
    exists: () => data !== undefined,
    data: () => (data === undefined ? undefined : cloneData(data)),
    get: (field: string) => (data === undefined ? undefined : getField(data, field)),
    metadata: { hasPendingWrites: false, fromCache: true },
  };
}

function makeQuerySnap(refs: DocumentReference[]) {
  const docs = refs.map(makeDocSnap);
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: (fn: (d: any) => void) => docs.forEach(fn),
    docChanges: () => docs.map((d) => ({ type: 'added', doc: d })),
    metadata: { hasPendingWrites: false, fromCache: true },
  };
}

function runQuery(q: Query | CollectionReference) {
  const col = q.type === 'query' ? q.collection : q;
  const constraints = q.type === 'query' ? q.constraints : [];
  const depth = col.path.split('/').length + 1;
  let refs: DocumentReference[] = [];
  store.forEach((_v, path) => {
    if (path.startsWith(col.path + '/') && path.split('/').length === depth) refs.push(makeDoc(path));
  });

  for (const c of constraints) {
    if (c.kind !== 'where') continue;
    refs = refs.filter((r) => {
      const v = getField(store.get(r.path), c.field);
      const t = c.value;
      switch (c.op) {
        case '==': return compare(v, t) === 0;
        case '!=': return compare(v, t) !== 0;
        case '<': return compare(v, t) < 0;
        case '<=': return compare(v, t) <= 0;
        case '>': return compare(v, t) > 0;
        case '>=': return compare(v, t) >= 0;
        case 'array-contains': return Array.isArray(v) && v.includes(t);
        case 'array-contains-any': return Array.isArray(v) && t.some((x: any) => v.includes(x));
        case 'in': return Array.isArray(t) && t.some((x: any) => compare(v, x) === 0);
        case 'not-in': return Array.isArray(t) && !t.some((x: any) => compare(v, x) === 0);
        default: return true;
      }
    });
  }

  const orders = constraints.filter((c): c is Extract<Constraint, { kind: 'orderBy' }> => c.kind === 'orderBy');
  if (orders.length) {
    refs.sort((a, b) => {
      for (const o of orders) {
        const r = compare(getField(store.get(a.path), o.field), getField(store.get(b.path), o.field));
        if (r !== 0) return o.dir === 'desc' ? -r : r;
      }
      return 0;
    });
  }

  for (const c of constraints) {
    if (c.kind === 'startAfter' || c.kind === 'startAt') {
      const target = c.value && c.value.ref ? c.value.ref.path : null;
      let idx = -1;
      if (target) idx = refs.findIndex((r) => r.path === target);
      else if (orders[0]) idx = refs.findIndex((r) => compare(getField(store.get(r.path), orders[0].field), c.value) >= 0) - (c.kind === 'startAt' ? 1 : 0);
      if (idx >= 0) refs = refs.slice(c.kind === 'startAfter' ? idx + 1 : idx);
    }
    if (c.kind === 'limit') refs = refs.slice(0, c.n);
    if (c.kind === 'limitToLast') refs = refs.slice(-c.n);
  }
  return refs;
}

// ---------- Writes ----------
function applyValue(current: any, incoming: any): any {
  if (isSentinel(incoming)) {
    switch (incoming.__op) {
      case 'serverTimestamp': return Timestamp.now();
      case 'increment': return (typeof current === 'number' ? current : 0) + incoming.n;
      case 'arrayUnion': {
        const arr = Array.isArray(current) ? [...current] : [];
        for (const it of incoming.items) if (!arr.some((x) => JSON.stringify(x) === JSON.stringify(it))) arr.push(it);
        return arr;
      }
      case 'arrayRemove': {
        const arr = Array.isArray(current) ? current : [];
        return arr.filter((x) => !incoming.items.some((it: any) => JSON.stringify(x) === JSON.stringify(it)));
      }
      case 'delete': return undefined;
    }
  }
  if (incoming instanceof Date) return Timestamp.fromDate(incoming);
  if (Array.isArray(incoming)) return incoming.map((v) => applyValue(undefined, v));
  if (incoming && typeof incoming === 'object' && !(incoming instanceof Timestamp)) {
    const out: any = {};
    for (const [k, v] of Object.entries(incoming)) {
      const r = applyValue(undefined, v);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  return incoming;
}

function deepMerge(target: any, src: any): any {
  const out = { ...(target || {}) };
  for (const [k, v] of Object.entries(src)) {
    if (isSentinel(v)) {
      const r = applyValue(out[k], v);
      if (r === undefined) delete out[k];
      else out[k] = r;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof Date)) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = applyValue(out[k], v);
    }
  }
  return out;
}

function setPath(obj: any, field: string, value: any) {
  const keys = field.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!cur[keys[i]] || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  const last = keys[keys.length - 1];
  const r = applyValue(cur[last], value);
  if (r === undefined) delete cur[last];
  else cur[last] = r;
}

function writeSet(ref: DocumentReference, data: DocumentData, opts?: { merge?: boolean }) {
  const next = opts?.merge ? deepMerge(store.get(ref.path), data) : applyValue(undefined, data);
  store.set(ref.path, next);
}
function writeUpdate(ref: DocumentReference, data: DocumentData) {
  const current = store.get(ref.path);
  if (!current) throw Object.assign(new Error(`No document to update: ${ref.path}`), { code: 'not-found' });
  const next = cloneData(current);
  for (const [k, v] of Object.entries(data)) setPath(next, k, v);
  store.set(ref.path, next);
}

export async function getDoc(ref: DocumentReference) {
  return makeDocSnap(ref);
}
export const getDocFromCache = getDoc;
export const getDocFromServer = getDoc;
export async function getDocs(q: Query | CollectionReference) {
  return makeQuerySnap(runQuery(q));
}
export const getDocsFromCache = getDocs;
export const getDocsFromServer = getDocs;

export async function setDoc(ref: DocumentReference, data: DocumentData, opts?: { merge?: boolean }) {
  writeSet(ref, data, opts);
  persistAndNotify();
}
export async function updateDoc(ref: DocumentReference, data: DocumentData) {
  writeUpdate(ref, data);
  persistAndNotify();
}
export async function addDoc(col: CollectionReference, data: DocumentData) {
  const ref = doc(col);
  writeSet(ref, data);
  persistAndNotify();
  return ref;
}
export async function deleteDoc(ref: DocumentReference) {
  store.delete(ref.path);
  persistAndNotify();
}

export function onSnapshot(target: any, ...args: any[]): Unsubscribe {
  const handler = typeof args[0] === 'function' ? args[0] : typeof args[1] === 'function' ? args[1] : args[0]?.next;
  const errorHandler = typeof args[0] === 'function' ? args[1] : typeof args[1] === 'function' ? args[2] : args[0]?.error;
  const emit = () => {
    try {
      handler?.(target.type === 'document' ? makeDocSnap(target) : makeQuerySnap(runQuery(target)));
    } catch (e) {
      errorHandler?.(e);
    }
  };
  setTimeout(emit, 0);
  listeners.add(emit);
  return () => listeners.delete(emit);
}

export function writeBatch(_db?: Firestore) {
  const ops: (() => void)[] = [];
  const batch = {
    set: (ref: DocumentReference, data: DocumentData, opts?: { merge?: boolean }) => (ops.push(() => writeSet(ref, data, opts)), batch),
    update: (ref: DocumentReference, data: DocumentData) => (ops.push(() => writeUpdate(ref, data)), batch),
    delete: (ref: DocumentReference) => (ops.push(() => store.delete(ref.path)), batch),
    commit: async () => {
      ops.forEach((op) => op());
      persistAndNotify();
    },
  };
  return batch;
}

export async function runTransaction<T>(_db: Firestore, fn: (tx: any) => Promise<T>): Promise<T> {
  const batch = writeBatch();
  const tx = {
    get: async (ref: DocumentReference) => makeDocSnap(ref),
    set: (ref: DocumentReference, data: DocumentData, opts?: { merge?: boolean }) => (batch.set(ref, data, opts), tx),
    update: (ref: DocumentReference, data: DocumentData) => (batch.update(ref, data), tx),
    delete: (ref: DocumentReference) => (batch.delete(ref), tx),
  };
  const result = await fn(tx);
  await batch.commit();
  return result;
}

export const enableIndexedDbPersistence = async (_db?: Firestore) => {};
export const enableMultiTabIndexedDbPersistence = async (_db?: Firestore) => {};
export const enableNetwork = async (_db?: Firestore) => {};
export const disableNetwork = async (_db?: Firestore) => {};
export const connectFirestoreEmulator = (..._args: unknown[]) => {};
export const collectionGroup = (_db: Firestore, id: string): CollectionReference => makeCollection(id);
export const documentId = () => '__name__';
