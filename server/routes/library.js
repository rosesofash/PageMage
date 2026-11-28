// /api/library — the reader's own shelves. Full CRUD:
//   GET    /api/library            list my entries (optional ?shelf=want|reading|read)
//   GET    /api/library/status     which Open Library books are already in my library (?olKeys=/works/A,/works/B)
//   GET    /api/library/:id        one entry
//   POST   /api/library            add a book (or move it to a new shelf if it's already there)
//   PUT    /api/library/:id        change shelf, rating, notes
//   DELETE /api/library/:id        remove it from my library
//
// Every query includes `ownerId: req.ownerId`, so nobody can read or change someone else's library.

import { Router } from "express";
import { Book } from "../models/Book.js";
import { LibraryEntry, SHELVES } from "../models/LibraryEntry.js";

export const libraryRouter = Router();

// READ (list)
libraryRouter.get("/", async (req, res) => {
  const filter = { ownerId: req.ownerId };
  if (req.query.shelf) {
    if (!SHELVES.includes(req.query.shelf)) return res.status(400).json({ error: "shelf must be want, reading or read" });
    filter.shelf = req.query.shelf;
  }
  const entries = await LibraryEntry.find(filter).populate("book").sort({ updatedAt: -1 });
  res.json(entries);
});

// READ (which of these search results do I already have?)
// Must come BEFORE "/:id", or Express would think "status" is an id.
libraryRouter.get("/status", async (req, res) => {
  const olKeys = String(req.query.olKeys ?? "").split(",").map((k) => k.trim()).filter(Boolean).slice(0, 100);
  if (!olKeys.length) return res.json({});
  const books = await Book.find({ olKey: { $in: olKeys } }, { olKey: 1 });
  const entries = await LibraryEntry.find({ ownerId: req.ownerId, book: { $in: books.map((b) => b._id) } });
  const keyById = new Map(books.map((b) => [String(b._id), b.olKey]));
  // → { "/works/OL82563W": { entryId, shelf }, ... }
  res.json(Object.fromEntries(entries.map((e) => [keyById.get(String(e.book)), { entryId: e._id, shelf: e.shelf }])));
});

// READ (one)
libraryRouter.get("/:id", async (req, res) => {
  const entry = await LibraryEntry.findOne({ _id: req.params.id, ownerId: req.ownerId }).populate("book");
  if (!entry) return res.status(404).json({ error: "Not in your library" });
  res.json(entry);
});

// CREATE
// Body is either { bookId, shelf }                     – a book already in our database (e.g. one you added by hand)
//            or  { book: { olKey, title, ... }, shelf } – an Open Library book; we save its facts the first time
libraryRouter.post("/", async (req, res) => {
  const { bookId, book: olBook, shelf = "want", savedFromGame = null } = req.body ?? {};

  let book;
  if (bookId) {
    book = await Book.findById(bookId);
    if (!book) return res.status(404).json({ error: "No book with that id" });
  } else if (olBook?.olKey) {
    // Find the book by its Open Library key, or create it if this is the first time anyone saved it.
    book = await Book.findOne({ olKey: olBook.olKey });
    if (!book) {
      book = await Book.create({
        source: "openlibrary",
        olKey: olBook.olKey,
        title: olBook.title,
        authors: olBook.authors,
        year: olBook.year ?? undefined,
        pages: olBook.pages ?? undefined,
        coverId: olBook.coverId ?? undefined,
        subjects: (olBook.subjects ?? []).slice(0, 10),
      });
    }
  } else {
    return res.status(400).json({ error: "Send either bookId or book.olKey" });
  }

  // Already in my library? Then "adding" it again just moves it to the new shelf.
  const existing = await LibraryEntry.findOne({ ownerId: req.ownerId, book: book._id });
  if (existing) {
    existing.shelf = shelf;
    await existing.save();
    await existing.populate("book");
    return res.status(200).json(existing);
  }

  const entry = await LibraryEntry.create({ ownerId: req.ownerId, book: book._id, shelf, savedFromGame });
  await entry.populate("book");
  res.status(201).json(entry); // 201 = "Created"
});

// UPDATE — only these three fields can change. Anything else in the body is ignored.
libraryRouter.put("/:id", async (req, res) => {
  const changes = {};
  for (const field of ["shelf", "rating", "notes"]) {
    if (req.body?.[field] !== undefined) changes[field] = req.body[field];
  }
  const entry = await LibraryEntry.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.ownerId },
    changes,
    { new: true, runValidators: true } // new: return the updated version · runValidators: check the schema rules on updates too
  ).populate("book");
  if (!entry) return res.status(404).json({ error: "Not in your library" });
  res.json(entry);
});

// DELETE — removes it from MY library. The Book stays, because other people may have it saved.
libraryRouter.delete("/:id", async (req, res) => {
  const entry = await LibraryEntry.findOneAndDelete({ _id: req.params.id, ownerId: req.ownerId });
  if (!entry) return res.status(404).json({ error: "Not in your library" });
  res.status(204).end(); // 204 = "done, nothing to send back"
});
