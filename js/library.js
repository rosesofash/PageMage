// The library page: my shelves (read + update + delete) and "add a book" (search or by hand = create).
// Every change goes through store.js → our Express API → MongoDB, then we reload the shelves.

import * as store from "./store.js";
import { searchBooks } from "./api/openlibrary.js";

const $ = (sel) => document.querySelector(sel);
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = {
  entries: [], // everything in my library
  shelf: store.SHELVES.some((s) => s.id === location.hash.slice(1)) ? location.hash.slice(1) : "want",
  results: [], // Open Library search results
  status: {}, // which results are already in my library: { olKey: { entryId, shelf } }
  openEntry: null, // the entry shown in the entry popup
  rating: null, // rating being edited in the popup
  editingBook: null, // manual book being edited (null = adding a new one)
};

const shelfOptions = (selected) =>
  store.SHELVES.map((s) => `<option value="${s.id}"${s.id === selected ? " selected" : ""}>${s.label}</option>`).join("");

/** Book cover inside the pixel frame, or the title on the gold gradient when there's no image. */
function coverHTML(book, size = "M") {
  const src = store.bookCover(book, size);
  return src
    ? `<img class="book-card__cover" src="${esc(src)}" alt="" loading="lazy" />`
    : `<span class="cover-fallback cover-fallback--book">${esc(book.title)}</span>`;
}

/** Read-only stars: each star is a dim star with a lit copy on top, cut to 0%, 50% or 100%. */
function starsHTML(rating) {
  if (!rating) return "";
  const stars = [1, 2, 3, 4, 5]
    .map((n) => {
      const fill = rating >= n ? 100 : rating >= n - 0.5 ? 50 : 0;
      return `<span class="star"><img class="star__base" src="img/star.png" alt="" /><img class="star__fill" src="img/star.png" alt="" style="clip-path: inset(0 ${100 - fill}% 0 0)" /></span>`;
    })
    .join("");
  return `<span class="stars" role="img" aria-label="${rating} out of 5 stars">${stars}</span>`;
}

/* ---------- Shelves (READ) ---------- */

async function loadLibrary() {
  try {
    state.entries = await store.getLibrary();
    renderTabs();
    renderShelf();
  } catch (err) {
    console.error(err);
    $("#shelf-status").textContent = "Couldn't load your library. Is the server running (npm run dev)?";
  }
}

function renderTabs() {
  $("#shelf-tabs").innerHTML = store.SHELVES.map((s) => {
    const count = state.entries.filter((e) => e.shelf === s.id).length;
    const active = s.id === state.shelf;
    return `<button class="chip shelf-tab${active ? " is-match" : ""}" type="button" role="tab" aria-selected="${active}" data-shelf="${s.id}">
      ${s.label} <span class="shelf-tab__count">${count}</span></button>`;
  }).join("");
}

function renderShelf() {
  const entries = state.entries.filter((e) => e.shelf === state.shelf);
  $("#shelf-status").textContent = entries.length ? "" : `Nothing on your ${store.shelfLabel(state.shelf)} shelf yet. Search below, or save books from the game wheel.`;
  $("#shelf-grid").innerHTML = entries
    .map(
      (e) => `
      <button class="book-card" type="button" data-entry="${e._id}">
        <span class="book-card__cover-wrap">${coverHTML(e.book)}</span>
        <span class="book-card__title">${esc(e.book.title)}</span>
        <span class="book-card__author">${esc(e.book.authors[0] ?? "")}</span>
        ${starsHTML(e.rating)}
        ${e.notes ? `<span class="book-card__notes">${esc(e.notes)}</span>` : ""}
      </button>`
    )
    .join("");
}

$("#shelf-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest("[data-shelf]");
  if (!tab) return;
  state.shelf = tab.dataset.shelf;
  history.replaceState(null, "", `#${state.shelf}`);
  renderTabs();
  renderShelf();
});

$("#shelf-grid").addEventListener("click", (e) => {
  const card = e.target.closest("[data-entry]");
  if (card) openEntry(state.entries.find((x) => x._id === card.dataset.entry));
});

// library.html#read opens the Read tab, even when only the # part of the address changes.
window.addEventListener("hashchange", () => {
  const shelf = location.hash.slice(1);
  if (!store.SHELVES.some((s) => s.id === shelf) || shelf === state.shelf) return;
  state.shelf = shelf;
  renderTabs();
  renderShelf();
});

/* ---------- Entry popup: shelf, rating, notes (UPDATE) + remove (DELETE) ---------- */

function openEntry(entry) {
  state.openEntry = entry;
  state.rating = entry.rating;
  const b = entry.book;
  $("#entry-cover").innerHTML = coverHTML(b, "L").replace("book-card__cover", "book-modal__cover");
  $("#entry-title").textContent = b.title;
  $("#entry-author").textContent = [b.authors.join(", "), b.year].filter(Boolean).join(" · ");
  $("#entry-tags").innerHTML = [b.source === "manual" ? `<span class="chip is-match">Added by hand</span>` : "", ...(b.subjects ?? []).slice(0, 6).map((t) => `<span class="chip">${esc(t)}</span>`)].join("");
  $("#entry-shelf").innerHTML = shelfOptions(entry.shelf);
  $("#entry-notes").value = entry.notes ?? "";
  updateNotesCount();
  $("#edit-manual").hidden = b.source !== "manual";
  renderStarInput();
  $("#entry-modal").showModal();
}

// Clickable stars: every star has a left half (n - 0.5) and a right half (n).
function renderStarInput(preview) {
  const shown = preview ?? state.rating ?? 0;
  $("#star-input").innerHTML = [1, 2, 3, 4, 5]
    .map((n) => {
      const fill = shown >= n ? 100 : shown >= n - 0.5 ? 50 : 0;
      return `<span class="star">
        <img class="star__base" src="img/star.png" alt="" />
        <img class="star__fill" src="img/star.png" alt="" style="clip-path: inset(0 ${100 - fill}% 0 0)" />
        <button class="star__half star__half--left" type="button" data-rate="${n - 0.5}" aria-label="${n - 0.5} stars"></button>
        <button class="star__half star__half--right" type="button" data-rate="${n}" aria-label="${n} star${n > 1 ? "s" : ""}"></button>
      </span>`;
    })
    .join("");
  $("#rating-text").textContent = state.rating ? `${state.rating} / 5` : "Not rated";
}

$("#star-input").addEventListener("click", (e) => {
  const half = e.target.closest("[data-rate]");
  if (!half) return;
  state.rating = Number(half.dataset.rate);
  renderStarInput();
  $(`#star-input [data-rate="${state.rating}"]`)?.focus();
});
$("#star-input").addEventListener("mouseover", (e) => {
  const half = e.target.closest("[data-rate]");
  if (half) renderStarInputPreview(Number(half.dataset.rate));
});
$("#star-input").addEventListener("mouseleave", () => renderStarInputPreview(null));
// Re-rendering on hover would replace the button under the mouse, so the preview only repaints the fills.
function renderStarInputPreview(value) {
  const shown = value ?? state.rating ?? 0;
  document.querySelectorAll("#star-input .star__fill").forEach((img, i) => {
    const n = i + 1;
    const fill = shown >= n ? 100 : shown >= n - 0.5 ? 50 : 0;
    img.style.clipPath = `inset(0 ${100 - fill}% 0 0)`;
  });
}
$("#clear-rating").addEventListener("click", () => {
  state.rating = null;
  renderStarInput();
});

function updateNotesCount() {
  $("#notes-count").textContent = `${$("#entry-notes").value.length} / 2000`;
}
$("#entry-notes").addEventListener("input", updateNotesCount);

$("#entry-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const entry = state.openEntry;
  try {
    await store.updateEntry(entry._id, { shelf: $("#entry-shelf").value, rating: state.rating, notes: $("#entry-notes").value });
    toast(`Saved “${entry.book.title}”`);
    $("#entry-modal").close();
    await loadLibrary();
  } catch (err) {
    toast(err.message);
  }
});

$("#remove-entry").addEventListener("click", async () => {
  const entry = state.openEntry;
  if (!confirm(`Remove “${entry.book.title}” from your library? Your rating and notes will be lost.`)) return;
  try {
    await store.removeEntry(entry._id);
    toast(`Removed “${entry.book.title}”`);
    $("#entry-modal").close();
    await loadLibrary();
    await refreshSearchStatus();
  } catch (err) {
    toast(err.message);
  }
});

$("#edit-manual").addEventListener("click", () => {
  $("#entry-modal").close();
  openManualForm(state.openEntry.book);
});

/* ---------- Add a book: search Open Library (CREATE) ---------- */

$("#search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("#search-input").value.trim();
  if (!q) return;
  $("#search-status").textContent = "Searching Open Library…";
  $("#search-results").innerHTML = "";
  try {
    state.results = (await searchBooks(q)).filter((b) => b.title);
    await refreshSearchStatus(false);
    $("#search-status").textContent = state.results.length ? `${state.results.length} results for “${q}”` : `No results for “${q}”. Try different words, or add it by hand.`;
    renderResults();
  } catch (err) {
    console.error(err);
    $("#search-status").textContent = "Couldn't reach Open Library. Check your connection and try again.";
  }
});

async function refreshSearchStatus(render = true) {
  if (!state.results.length) return;
  try {
    state.status = await store.getLibraryStatus(state.results.map((b) => b.key));
  } catch {
    state.status = {};
  }
  if (render) renderResults();
}

function renderResults() {
  $("#search-results").innerHTML = state.results
    .map((b, i) => {
      const inLibrary = state.status[b.key];
      return `
      <div class="book-card result-card">
        <span class="book-card__cover-wrap">${coverHTML(b)}</span>
        <span class="book-card__title">${esc(b.title)}</span>
        <span class="book-card__author">${esc(b.authors[0] ?? "Unknown author")}${b.year ? ` · ${b.year}` : ""}</span>
        ${
          inLibrary
            ? `<span class="chip is-match">In library · ${esc(store.shelfLabel(inLibrary.shelf))}</span>`
            : `<span class="add-row">
                <label class="visually-hidden" for="shelf-${i}">Shelf for ${esc(b.title)}</label>
                <select class="field-input field-input--small" id="shelf-${i}">${shelfOptions("want")}</select>
                <button class="btn btn-pixel btn-small" type="button" data-add="${i}">Add</button>
              </span>`
        }
      </div>`;
    })
    .join("");
}

$("#search-results").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const i = Number(btn.dataset.add);
  const book = state.results[i];
  const shelf = $(`#shelf-${i}`).value;
  btn.disabled = true;
  try {
    await store.addOpenLibraryBook(book, shelf);
    toast(`Added “${book.title}” to ${store.shelfLabel(shelf)}`);
    await loadLibrary();
    await refreshSearchStatus();
  } catch (err) {
    toast(err.message);
    btn.disabled = false;
  }
});

/* ---------- Add / edit a book by hand (CREATE, UPDATE, DELETE on /api/books) ---------- */

const manualForm = $("#manual-form");
// form.elements.namedItem("title") — NOT form.title, which is the form's own tooltip attribute.
const field = (name) => manualForm.elements.namedItem(name);

function openManualForm(book = null) {
  state.editingBook = book;
  manualForm.reset();
  $("#manual-error").textContent = "";
  $("#manual-title").textContent = book ? "Edit book details" : "Add a book by hand";
  $("#manual-intro").hidden = Boolean(book);
  $("#manual-submit").textContent = book ? "Save book" : "Add to my library";
  $("#delete-manual").hidden = !book;
  $("#manual-shelf-field").hidden = Boolean(book);
  field("shelf").innerHTML = shelfOptions(state.shelf);
  if (book) {
    field("title").value = book.title;
    field("authors").value = book.authors.join(", ");
    field("year").value = book.year ?? "";
    field("pages").value = book.pages ?? "";
    field("coverUrl").value = book.coverUrl ?? "";
    field("subjects").value = (book.subjects ?? []).join(", ");
  } else if ($("#search-input").value.trim()) {
    field("title").value = $("#search-input").value.trim(); // save some typing
  }
  $("#manual-modal").showModal();
  field("title").focus();
}

$("#open-manual").addEventListener("click", () => openManualForm());

function readManualForm() {

  const list = (text) => text.split(",").map((s) => s.trim()).filter(Boolean);
  const fields = {
    title: field("title").value.trim(),
    authors: list(field("authors").value),
    year: field("year").value ? Number(field("year").value) : null,
    pages: field("pages").value ? Number(field("pages").value) : null,
    coverUrl: field("coverUrl").value.trim(),
    subjects: list(field("subjects").value),
  };
  // Check the obvious things here so the reader gets instant feedback. The server checks again anyway.
  if (!fields.title) return { error: "Give the book a title." };
  if (!fields.authors.length) return { error: "Add at least one author." };
  if (fields.subjects.length > 10) return { error: "Up to 10 subjects, please." };
  if (fields.coverUrl && !/^https?:\/\//i.test(fields.coverUrl)) return { error: "The cover link should start with https://" };
  for (const key of ["year", "pages"]) if (fields[key] === null) delete fields[key];
  return { fields };
}

manualForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { fields, error } = readManualForm();
  if (error) {
    $("#manual-error").textContent = error;
    return;
  }
  const submit = $("#manual-submit");
  submit.disabled = true;
  try {
    if (state.editingBook) {
      await store.updateManualBook(state.editingBook._id, fields); // PUT /api/books/:id
      toast(`Updated “${fields.title}”`);
    } else {
      const book = await store.createManualBook(fields); // 1. POST /api/books
      const shelf = field("shelf").value;
      await store.addBookById(book._id, shelf); // 2. POST /api/library
      state.shelf = shelf;
      history.replaceState(null, "", `#${shelf}`);
      toast(`Added “${book.title}” to ${store.shelfLabel(shelf)}`);
    }
    $("#manual-modal").close();
    await loadLibrary();
  } catch (err) {
    $("#manual-error").textContent = err.message;
  } finally {
    submit.disabled = false;
  }
});

$("#delete-manual").addEventListener("click", async () => {
  const book = state.editingBook;
  if (!confirm(`Delete “${book.title}” completely? It will disappear from your shelves too.`)) return;
  try {
    await store.deleteManualBook(book._id); // DELETE /api/books/:id
    toast(`Deleted “${book.title}”`);
    $("#manual-modal").close();
    await loadLibrary();
  } catch (err) {
    $("#manual-error").textContent = err.message;
  }
});

/* ---------- Dialogs + toast ---------- */

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]") || e.target === dialog) dialog.close();
  });
});

let toastTimer;
function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2400);
}

/* ---------- Start ---------- */

renderTabs();
loadLibrary();
