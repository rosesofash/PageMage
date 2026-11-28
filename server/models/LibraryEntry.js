// A LibraryEntry is ONE book on ONE person's shelf, plus what they think of it.
// It doesn't copy the book's details; it stores the Book's _id and we `populate("book")` when reading.

import mongoose from "mongoose";

export const SHELVES = ["want", "reading", "read"];

const libraryEntrySchema = new mongoose.Schema(
  {
    // Whose library this is. For now: the random guest id each browser makes for itself.
    // After login (stretch goal) it becomes the User's _id. Same field either way.
    ownerId: { type: String, required: true, index: true },

    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },

    shelf: { type: String, enum: { values: SHELVES, message: "Shelf must be want, reading or read" }, default: "want" },

    // 0.5 to 5 in half-star steps. null = not rated.
    rating: {
      type: Number,
      default: null,
      min: [0.5, "Rating must be at least 0.5"],
      max: [5, "Rating can't be more than 5"],
      validate: {
        validator: (v) => v === null || Number.isInteger(v * 2), // 3.5 ✓  3.7 ✗
        message: "Rating must be in half-star steps (e.g. 3 or 3.5)",
      },
    },

    notes: { type: String, trim: true, maxlength: [2000, "Notes can be at most 2,000 characters"], default: "" },

    // Which game it was recommended for, e.g. "signalis" (an id from js/data/games.js).
    savedFromGame: { type: String, default: null },
  },
  { timestamps: true }
);

// The database itself refuses a second entry for the same book in the same library.
libraryEntrySchema.index({ ownerId: 1, book: 1 }, { unique: true });

export const LibraryEntry = mongoose.models.LibraryEntry || mongoose.model("LibraryEntry", libraryEntrySchema);
