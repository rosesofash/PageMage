// /api/books — books typed in by hand when Open Library doesn't have them. Full CRUD:
//   GET    /api/books?q=dune   search MY hand-added books by title or author
//   GET    /api/books/:id      one book (any source)
//   POST   /api/books          create a manual book
//   PUT    /api/books/:id      edit a manual book I created
//   DELETE /api/books/:id      delete a manual book I created (and every library entry pointing at it)
//
// To add a new manual book to a shelf, the page makes two calls:
//   1. POST /api/books           → returns the new book with its _id
//   2. POST /api/library { bookId, shelf }

import { Router } from "express";
import { Book } from "../models/Book.js";
import { LibraryEntry } from "../models/LibraryEntry.js";

export const booksRouter = Router();

// Only the fields the form is allowed to set. `source` and `createdBy` are decided by the server, not the browser.
function pickBookFields(body = {}) {
  const fields = {};
  for (const key of ["title", "authors", "year", "pages", "coverUrl", "subjects"]) {
    if (body[key] !== undefined) fields[key] = body[key];
  }
  if (typeof fields.authors === "string") fields.authors = fields.authors.split(",").map((a) => a.trim()).filter(Boolean);
  if (typeof fields.subjects === "string") fields.subjects = fields.subjects.split(",").map((s) => s.trim()).filter(Boolean);
  return fields;
}

// Turns user text into a safe regular expression ("c++" would otherwise break the search).
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// READ (search)
booksRouter.get("/", async (req, res) => {
  const filter = { source: "manual", createdBy: req.ownerId };
  const q = String(req.query.q ?? "").trim();
  if (q) {
    const match = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: match }, { authors: match }];
  }
  res.json(await Book.find(filter).sort({ title: 1 }).limit(50));
});

// READ (one)
booksRouter.get("/:id", async (req, res) => {
  const book = await Book.findById(req.params.id);
  if (!book) return res.status(404).json({ error: "No book with that id" });
  res.json(book);
});

// CREATE
booksRouter.post("/", async (req, res) => {
  const book = await Book.create({ ...pickBookFields(req.body), source: "manual", createdBy: req.ownerId });
  res.status(201).json(book);
});

// Shared check for edit + delete: it must exist, be manual, and be yours.
async function findOwnManualBook(req, res) {
  const book = await Book.findById(req.params.id);
  if (!book) {
    res.status(404).json({ error: "No book with that id" });
    return null;
  }
  if (book.source !== "manual" || book.createdBy !== req.ownerId) {
    res.status(403).json({ error: "You can only change books you added by hand" }); // 403 = "not allowed"
    return null;
  }
  return book;
}

// UPDATE
booksRouter.put("/:id", async (req, res) => {
  const book = await findOwnManualBook(req, res);
  if (!book) return;
  book.set(pickBookFields(req.body));
  await book.save(); // save() runs the schema validators
  res.json(book);
});

// DELETE
booksRouter.delete("/:id", async (req, res) => {
  const book = await findOwnManualBook(req, res);
  if (!book) return;
  await LibraryEntry.deleteMany({ book: book._id });
  await book.deleteOne();
  res.status(204).end();
});
