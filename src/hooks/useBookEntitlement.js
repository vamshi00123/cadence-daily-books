import { useCallback, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "vk_entitlement_v1";
const FREE_BOOK_LIMIT = 1;

const DEFAULT_ENTITLEMENT = {
  userId: "",
  tier: "free", // "free" | "weekly" | "annual" | "founding_lifetime"
  status: "active",
  isPro: false,
  unlimitedAccess: false,
  foundingBadge: false,
  foundingSpotNumber: null,
  unlockedBookIds: [],
  expiresAt: null,
};

function getOrCreateSessionId() {
  if (typeof window === "undefined") return "guest_ssr";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.userId) return parsed.userId;
    }
    const id = `vk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    return id;
  } catch {
    return `vk_${Date.now().toString(36)}`;
  }
}

function getIstWeekWindow() {
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const day = istNow.getUTCDay();
  const offsetToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(istNow);
  monday.setUTCDate(istNow.getUTCDate() + offsetToMon);
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 4);
  const fmt = (d) => d.toISOString().slice(0, 10);
  return { isWeekday: day >= 1 && day <= 5, mondayStr: fmt(monday), fridayStr: fmt(friday) };
}

export function isProEntitlement(entitlement) {
  if (!entitlement) return false;
  if (entitlement.tier === "founding_lifetime" && entitlement.status === "active") return true;
  if ((entitlement.tier === "weekly" || entitlement.tier === "annual") && entitlement.status === "active") {
    if (!entitlement.expiresAt) return true;
    return Date.parse(entitlement.expiresAt) > Date.now();
  }
  return Boolean(entitlement.isPro || entitlement.unlimitedAccess);
}

export function isWeeklyBlocked(entitlement, book) {
  if (!entitlement || entitlement.tier !== "weekly" || entitlement.status !== "active") return false;
  const win = getIstWeekWindow();
  if (!win.isWeekday) return true;
  const bDate = typeof book?.date === "string" ? book.date.slice(0, 10) : "";
  return Boolean(bDate && (bDate < win.mondayStr || bDate > win.fridayStr));
}

/**
 * Enforces the 1-book Free tier cap cleanly and syncs Firestore entitlements when configured.
 * Accepts optional Firebase auth/db instances (`firebaseAuth`, `firestoreDb`, `doc`, `onSnapshot`).
 */
export function useBookEntitlement(options = {}) {
  const { firebaseUser = null, firestore = null, docFn = null, onSnapshotFn = null } = options;

  const [entitlement, setEntitlement] = useState(() => {
    const fallbackId = getOrCreateSessionId();
    if (typeof window === "undefined") return { ...DEFAULT_ENTITLEMENT, userId: fallbackId };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_ENTITLEMENT, userId: fallbackId };
      return { ...DEFAULT_ENTITLEMENT, ...JSON.parse(raw), userId: JSON.parse(raw).userId || fallbackId };
    } catch {
      return { ...DEFAULT_ENTITLEMENT, userId: fallbackId };
    }
  });

  const [blockedBook, setBlockedBook] = useState(null);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  const persistLocal = useCallback((next) => {
    setEntitlement(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, []);

  // Optional real-time Firestore listener when Firebase client SDK is attached
  useEffect(() => {
    if (!firebaseUser?.uid || !firestore || !docFn || !onSnapshotFn) return undefined;
    const userRef = docFn(firestore, "users", firebaseUser.uid);
    const unsub = onSnapshotFn(userRef, (snap) => {
      if (!snap.exists()) return;
      const remote = snap.data();
      persistLocal({
        ...entitlement,
        userId: firebaseUser.uid,
        tier: remote.tier || "free",
        status: remote.status || "active",
        unlimitedAccess: Boolean(remote.unlimitedAccess),
        foundingBadge: Boolean(remote.foundingBadge),
        foundingSpotNumber: remote.foundingSpotNumber || null,
        expiresAt: remote.expiresAt || null,
      });
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, firestore]);

  const hasPro = useMemo(() => isProEntitlement(entitlement), [entitlement]);

  const canAccessBook = useCallback(
    (bookId) => {
      if (!bookId) return true;
      if (hasPro) return true;
      const list = Array.isArray(entitlement.unlockedBookIds) ? entitlement.unlockedBookIds : [];
      if (list.includes(bookId)) return true;
      return list.length < FREE_BOOK_LIMIT;
    },
    [entitlement.unlockedBookIds, hasPro]
  );

  /**
   * Call whenever the user attempts to open or play a book.
   * Allows the 1st book cleanly; triggers UpgradeModal when clicking a 2nd book on Free tier.
   */
  const requestBookAccess = useCallback(
    (book) => {
      const bookId = typeof book === "string" ? book : book?.id;
      if (!bookId) return true;

      if (hasPro) return true;

      const list = Array.isArray(entitlement.unlockedBookIds) ? entitlement.unlockedBookIds : [];
      if (list.includes(bookId)) return true;

      if (list.length < FREE_BOOK_LIMIT) {
        const nextIds = [...list, bookId];
        persistLocal({
          ...entitlement,
          unlockedBookIds: nextIds,
        });
        fetch("/api/entitlement", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: entitlement.userId, bookId }),
        }).catch(() => {});
        return true;
      }

      setBlockedBook(typeof book === "object" ? book : { id: bookId, title: "this edition" });
      setIsUpgradeModalOpen(true);
      return false;
    },
    [entitlement, hasPro, persistLocal]
  );

  const applyServerEntitlement = useCallback(
    (serverData) => {
      if (!serverData) return;
      persistLocal({
        ...entitlement,
        tier: serverData.tier || entitlement.tier,
        status: serverData.status || "active",
        unlimitedAccess: Boolean(serverData.unlimitedAccess ?? true),
        foundingBadge: Boolean(serverData.foundingBadge),
        foundingSpotNumber: serverData.foundingSpotNumber || entitlement.foundingSpotNumber,
        expiresAt: serverData.expiresAt ?? null,
      });
      setIsUpgradeModalOpen(false);
      setBlockedBook(null);
    },
    [entitlement, persistLocal]
  );

  const closeUpgradeModal = useCallback(() => {
    setIsUpgradeModalOpen(false);
  }, []);

  return {
    entitlement,
    hasPro,
    freeBooksUsed: (entitlement.unlockedBookIds || []).length,
    freeBookLimit: FREE_BOOK_LIMIT,
    blockedBook,
    isUpgradeModalOpen,
    canAccessBook,
    requestBookAccess,
    applyServerEntitlement,
    closeUpgradeModal,
    setIsUpgradeModalOpen,
  };
}

export default useBookEntitlement;
