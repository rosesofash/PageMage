// A Book is the FACTS about a book (title, authors, cover...), shared by everyone who saves it.
// What one person thinks of it (shelf, rating, notes) lives in LibraryEntry instead.
//
// Two kinds of book end up here:
//   source "openlibrary" – saved from search or recommendations; identified by its Open Library key
//   source "manual"      – typed into the add-a-book form because Open Library didn't have it

import mongoose from "mongoose";

const bookSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ["openlibrary", "manual"], required: true },

    // e.g. "/works/OL82563W". `sparse` lets many manual books have no key while keys that DO exist stay unique.
    olKey: { type: String, unique: true, sparse: true, trim: true },

    title: { type: String, required: [true, "A book needs a title"], trim: true, maxlength: 300 },
    authors: {
      type: [{ type: String, trim: true, maxlength: 200 }],
      validate: { validator: (list) => list.length > 0, message: "A book needs at least one author" },
    },
    year: { type: Number, min: 0, max: 3000 },
    pages: { type: Number, min: 1 },
    coverId: Number, // Open Library cover id → https://covers.openlibrary.org/b/id/<id>-M.jpg
    // image link typed into the manual form; must be a web address
    coverUrl: {
      type: String,
      trim: true,
      maxlength: 1000,
      validate: { validator: (v) => !v || /^https?:\/\//i.test(v), message: "The cover link should start with https://" },
    },
    subjects: {
      type: [{ type: String, trim: true, maxlength: 100 }],
      validate: { validator: (list) => list.length <= 10, message: "At most 10 subjects" },
    },

    // Owner id of whoever typed in a manual book. Only they may edit or delete it.
    createdBy: { type: String },
  },
  { timestamps: true } // adds createdAt + updatedAt automatically
);

// An Open Library book must have its key; a manual book must say who created it.
bookSchema.pre("validate", function () {
  if (this.source === "openlibrary" && !this.olKey) this.invalidate("olKey", "Open Library books need an olKey");
  if (this.source === "manual" && !this.createdBy) this.invalidate("createdBy", "Manual books need a createdBy");
});

// `models.Book ||` stops Mongoose complaining if the file is loaded twice (happens with --watch reloads).
export const Book = mongoose.models.Book || mongoose.model("Book", bookSchema);
