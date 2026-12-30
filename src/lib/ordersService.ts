import {
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { makeCoverThumbFromDataUrl } from './imageUtils';
import {
  BLUEPRINT_LIMITS,
  deriveOrderStatus,
  generateOrderCode,
  type OrderFormInput,
  type OrderImageRecord,
  type OrderRecord,
  type OrderUpdateRecord,
  sanitizeFileName,
} from './types';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in first to manage orders.');
  }
  return uid;
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

/**
 * When offline (or on very flaky connections), Firestore with persistentLocalCache
 * persists writes immediately to IndexedDB and fires local onSnapshot listeners,
 * but the returned Promise does not resolve until the server acknowledges it.
 * This helper prevents buttons from hanging on "Saving..." while offline.
 */
async function commitOfflineAware(
  writePromise: Promise<void>,
  operationType: OperationType,
  path: string,
): Promise<boolean> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    writePromise.catch((err) => {
      console.error(`Queued offline write failed later (${operationType} ${path}):`, err);
    });
    return true;
  }

  let timeoutId: number | undefined;
  const offlineRace = new Promise<'timeout'>((resolve) => {
    timeoutId = window.setTimeout(() => resolve('timeout'), 4500);
  });

  try {
    const outcome = await Promise.race([
      writePromise.then(() => 'done' as const),
      offlineRace,
    ]);
    if (outcome === 'timeout') {
      writePromise.catch((err) => {
        console.error(`Deferred write failed (${operationType} ${path}):`, err);
      });
      return true;
    }
    return false;
  } catch (error) {
    handleFirestoreError(error, operationType, path);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

async function getDocsOfflineFirst(q: Query<DocumentData>): Promise<QuerySnapshot<DocumentData>> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    return getDocsFromCache(q);
  }
  try {
    return await getDocs(q);
  } catch {
    return getDocsFromCache(q);
  }
}

export function validateOrderInput(input: OrderFormInput): string | null {
  const name = input.customerName.trim();
  const details = input.orderDetails.trim();
  const note = input.progressNote.trim();

  if (name.length < BLUEPRINT_LIMITS.CUSTOMER_NAME_MIN) {
    return 'Please enter the customer name.';
  }
  if (name.length > BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX) {
    return `Customer name must be ${BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX} characters or less.`;
  }
  if (details.length < BLUEPRINT_LIMITS.ORDER_DETAILS_MIN) {
    return 'Please enter order details.';
  }
  if (details.length > BLUEPRINT_LIMITS.ORDER_DETAILS_MAX) {
    return `Order details must be ${BLUEPRINT_LIMITS.ORDER_DETAILS_MAX} characters or less.`;
  }
  if (!BLUEPRINT_LIMITS.DUE_DATE_PATTERN.test(input.dueDate)) {
    return 'Please select a valid due date.';
  }
  if (input.progress < 0 || input.progress > 100) {
    return 'Progress must be between 0% and 100%.';
  }
  if (note.length > BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX) {
    return `Progress note must be ${BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX} characters or less.`;
  }
  if (input.images.length > BLUEPRINT_LIMITS.MAX_IMAGES) {
    return `You can upload up to ${BLUEPRINT_LIMITS.MAX_IMAGES} reference images per order.`;
  }
  return null;
}

export async function createOrder(input: OrderFormInput): Promise<string> {
  const uid = requireUid();
  const validationError = validateOrderInput(input);
  if (validationError) throw new Error(validationError);

  const orderRef = doc(collection(db, 'orders'));
  const orderId = orderRef.id;
  const progress = Math.max(0, Math.min(100, Math.round(input.progress)));
  const status = deriveOrderStatus(progress);
  const cleanNote = clampString(input.progressNote, BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX);
  const images = input.images.slice(0, BLUEPRINT_LIMITS.MAX_IMAGES);

  const coverThumb = images[0]
    ? images[0].thumbDataUrl ?? (await makeCoverThumbFromDataUrl(images[0].dataUrl))
    : '';

  const batch = writeBatch(db);

  batch.set(orderRef, {
    orderCode: generateOrderCode(),
    customerName: clampString(input.customerName, BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX),
    orderDetails: clampString(input.orderDetails, BLUEPRINT_LIMITS.ORDER_DETAILS_MAX),
    dueDate: input.dueDate,
    isPriority: Boolean(input.isPriority),
    progress,
    status,
    progressNote: cleanNote,
    imageCount: images.length,
    coverThumb:
      coverThumb.length <= BLUEPRINT_LIMITS.COVER_THUMB_MAX ? coverThumb : '',
    ownerId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  images.forEach((img, idx) => {
    const imgRef = doc(collection(db, 'orders', orderId, 'images'));
    batch.set(imgRef, {
      orderId,
      ownerId: uid,
      slotIndex: idx + 1,
      fileName: sanitizeFileName(img.fileName),
      mimeType: img.mimeType,
      dataUrl: img.dataUrl,
      width: Math.max(1, Math.min(4096, Math.round(img.width))),
      height: Math.max(1, Math.min(4096, Math.round(img.height))),
      createdAt: serverTimestamp(),
    });
  });

  const updateRef = doc(collection(db, 'orders', orderId, 'updates'));
  batch.set(updateRef, {
    orderId,
    ownerId: uid,
    progress,
    status,
    note: cleanNote || (progress === 100 ? 'Order encoded as ready to ship.' : 'Order encoded.'),
    createdAt: serverTimestamp(),
  });

  await commitOfflineAware(batch.commit(), OperationType.CREATE, `orders/${orderId}`);
  return orderId;
}

export async function updateOrder(
  existingOrder: OrderRecord,
  input: OrderFormInput,
  previousImages: OrderImageRecord[],
): Promise<void> {
  const uid = requireUid();
  const validationError = validateOrderInput(input);
  if (validationError) throw new Error(validationError);

  const orderId = existingOrder.id;
  const progress = Math.max(0, Math.min(100, Math.round(input.progress)));
  const status = deriveOrderStatus(progress);
  const cleanNote = clampString(input.progressNote, BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX);
  const images = input.images.slice(0, BLUEPRINT_LIMITS.MAX_IMAGES);

  const coverThumb = images[0]
    ? images[0].thumbDataUrl ?? (await makeCoverThumbFromDataUrl(images[0].dataUrl))
    : '';

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', orderId);

  batch.update(orderRef, {
    customerName: clampString(input.customerName, BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX),
    orderDetails: clampString(input.orderDetails, BLUEPRINT_LIMITS.ORDER_DETAILS_MAX),
    dueDate: input.dueDate,
    isPriority: Boolean(input.isPriority),
    progress,
    status,
    progressNote: cleanNote,
    imageCount: images.length,
    coverThumb:
      coverThumb.length <= BLUEPRINT_LIMITS.COVER_THUMB_MAX ? coverThumb : '',
    updatedAt: serverTimestamp(),
  });

  const keepIds = new Set(images.map((i) => i.existingId).filter(Boolean));
  for (const oldImg of previousImages) {
    if (!keepIds.has(oldImg.id)) {
      batch.delete(doc(db, 'orders', orderId, 'images', oldImg.id));
    }
  }

  images.forEach((img, idx) => {
    const slotIndex = idx + 1;
    if (img.existingId) {
      const old = previousImages.find((p) => p.id === img.existingId);
      if (old && old.slotIndex !== slotIndex) {
        batch.update(doc(db, 'orders', orderId, 'images', img.existingId), {
          slotIndex,
          fileName: sanitizeFileName(img.fileName),
          mimeType: img.mimeType,
          dataUrl: img.dataUrl,
          width: Math.max(1, Math.min(4096, Math.round(img.width))),
          height: Math.max(1, Math.min(4096, Math.round(img.height))),
        });
      }
    } else {
      const imgRef = doc(collection(db, 'orders', orderId, 'images'));
      batch.set(imgRef, {
        orderId,
        ownerId: uid,
        slotIndex,
        fileName: sanitizeFileName(img.fileName),
        mimeType: img.mimeType,
        dataUrl: img.dataUrl,
        width: Math.max(1, Math.min(4096, Math.round(img.width))),
        height: Math.max(1, Math.min(4096, Math.round(img.height))),
        createdAt: serverTimestamp(),
      });
    }
  });

  if (
    progress !== existingOrder.progress ||
    cleanNote !== existingOrder.progressNote
  ) {
    const updateRef = doc(collection(db, 'orders', orderId, 'updates'));
    batch.set(updateRef, {
      orderId,
      ownerId: uid,
      progress,
      status,
      note:
        cleanNote ||
        (progress === 100
          ? 'Marked done and ready to ship.'
          : `Progress updated to ${progress}%.`),
      createdAt: serverTimestamp(),
    });
  }

  await commitOfflineAware(batch.commit(), OperationType.UPDATE, `orders/${orderId}`);
}

export async function toggleOrderPriority(
  orderId: string,
  nextPriority: boolean,
): Promise<void> {
  requireUid();
  await commitOfflineAware(
    updateDoc(doc(db, 'orders', orderId), {
      isPriority: Boolean(nextPriority),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `orders/${orderId}`,
  );
}

export async function updateOrderProgress(
  orderId: string,
  rawProgress: number,
  noteInput: string,
): Promise<void> {
  const uid = requireUid();
  const progress = Math.max(0, Math.min(100, Math.round(rawProgress)));
  const status = deriveOrderStatus(progress);
  const cleanNote = clampString(noteInput, BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX);

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', orderId), {
    progress,
    status,
    progressNote: cleanNote,
    updatedAt: serverTimestamp(),
  });

  const updateRef = doc(collection(db, 'orders', orderId, 'updates'));
  batch.set(updateRef, {
    orderId,
    ownerId: uid,
    progress,
    status,
    note:
      cleanNote ||
      (progress === 100
        ? 'Marked done and ready to ship.'
        : `Progress updated to ${progress}%.`),
    createdAt: serverTimestamp(),
  });

  await commitOfflineAware(batch.commit(), OperationType.UPDATE, `orders/${orderId}`);
}

export async function fetchOrderImages(orderId: string): Promise<OrderImageRecord[]> {
  const uid = requireUid();
  const path = `orders/${orderId}/images`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('orderId', '==', orderId),
      limit(BLUEPRINT_LIMITS.MAX_IMAGES),
    );
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderImageRecord, 'id'>),
      }))
      .sort((a, b) => a.slotIndex - b.slotIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOrderUpdates(orderId: string): Promise<OrderUpdateRecord[]> {
  const uid = requireUid();
  const path = `orders/${orderId}/updates`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('orderId', '==', orderId),
      limit(50),
    );
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderUpdateRecord, 'id'>),
      }))
      .sort((a, b) => {
        const at = a.createdAt?.toMillis?.() ?? Date.now();
        const bt = b.createdAt?.toMillis?.() ?? Date.now();
        return bt - at;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteOrderWithChildren(orderId: string): Promise<void> {
  const uid = requireUid();
  const path = `orders/${orderId}`;
  try {
    const [imgSnap, updSnap] = await Promise.all([
      getDocsOfflineFirst(
        query(
          collection(db, 'orders', orderId, 'images'),
          where('ownerId', '==', uid),
          where('orderId', '==', orderId),
          limit(10),
        ),
      ),
      getDocsOfflineFirst(
        query(
          collection(db, 'orders', orderId, 'updates'),
          where('ownerId', '==', uid),
          where('orderId', '==', orderId),
          limit(100),
        ),
      ),
    ]);

    const batch = writeBatch(db);
    imgSnap.forEach((d) => batch.delete(d.ref));
    updSnap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'orders', orderId));
    await commitOfflineAware(batch.commit(), OperationType.DELETE, path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
