// The frontend's ONE door to our backend. Every page talks to MongoDB through these functions,
// which call the Express API with fetch(). (Before Project 3 this file faked it with localStorage.)
//
//   Library entries  →  /api/library   (my shelves: want / reading / read, rating, notes)
//   Manual books     →  /api/books     (books typed in by hand when Open Library doesn't have them)

import { coverUrl } from "./api/openlibrary.js";

export const SHELVES = [
  { id: "want", label: "Want to read" },
  { id: "reading", label: "Reading" },
  { id: "read", label: "Read" },
];
export const shelfLabel = (id) => SHELVES.find((s) => s.id === id)?.label ?? id;

/* ---------- Who am I? ---------- */

// Until login exists, each browser makes a random id once and keeps it. The server uses it to keep
// libraries apart. Clearing site data = a fresh, empty library.
const GUEST_KEY = "pagemage:guestId";
let memoryGuestId; // fallback if localStorage is blocked (private mode)

export function getGuestId() {
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    return (memoryGuestId ??= crypto.randomUUID());
  }
}

/* ---------- One helper for every request ---------- */

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { "X-Guest-Id": getGuestId(), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null; // DELETE: nothing to read
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* ---------- Library entries ---------- */

/** All my entries, newest first. Pass a shelf id to get just that shelf. */
export const getLibrary = (shelf) => api(`/api/library${shelf ? `?shelf=${shelf}` : ""}`);

/** Which of these Open Library keys are already in my library → { "/works/OL1W": { entryId, shelf } } */
export const getLibraryStatus = (olKeys) =>
  olKeys.length ? api(`/api/library/status?olKeys=${encodeURIComponent(olKeys.join(","))}`) : Promise.resolve({});

/** Save an Open Library book (from recommendations or search). Adding it again moves it to `shelf`. */
export function addOpenLibraryBook(book, shelf = "want", game = null) {
  return api("/api/library", {
    method: "POST",
    body: {
      shelf,
      savedFromGame: game?.id ?? null,
      book: {
        olKey: book.key,
        title: book.title,
        authors: book.authors?.length ? book.authors : ["Unknown author"],
        year: book.year ?? undefined,
        pages: book.pages ?? undefined,
        coverId: book.coverId ?? undefined,
        subjects: (book.tags ?? book.subjects ?? []).slice(0, 10),
      },
    },
  });
}

/** Put a book that's already in our database (e.g. a manual one) on a shelf. */
export const addBookById = (bookId, shelf = "want") => api("/api/library", { method: "POST", body: { bookId, shelf } });

/** Change shelf, rating (0.5–5, or null to clear) and/or notes. */
export const updateEntry = (entryId, changes) => api(`/api/library/${entryId}`, { method: "PUT", body: changes });

export const removeEntry = (entryId) => api(`/api/library/${entryId}`, { method: "DELETE" });

/* ---------- Manual books ---------- */

export const createManualBook = (fields) => api("/api/books", { method: "POST", body: fields });
export const updateManualBook = (bookId, fields) => api(`/api/books/${bookId}`, { method: "PUT", body: fields });
export const deleteManualBook = (bookId) => api(`/api/books/${bookId}`, { method: "DELETE" });

/* ---------- Display helpers ---------- */

/** Cover image for a saved book: Open Library cover id, or the link typed into the manual form. */
export function bookCover(book, size = "M") {
  return book.coverId ? coverUrl(book.coverId, size) : book.coverUrl || null;
}
