import { GAMES } from "./data/games.js";
import { recommendBooks } from "./recommend.js";
import { getWork, cleanDescription, coverUrl, storeLinks } from "./api/openlibrary.js";
import { getWikiImage } from "./api/wikipedia.js";
import { Carousel } from "./ui/carousel.js";
import * as store from "./store.js";

const $ = (sel) => document.querySelector(sel);

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fmt = new Intl.NumberFormat();

const state = {
  game: null,
  books: [],
  openBook: null,
  entries: [], // everything in my library (all shelves), from MongoDB via store.js
  requestId: 0,
};

/* ---------- Game covers ---------- */

function gameCoverUrl(game) {
  return game.cover ? Promise.resolve(game.cover) : getWikiImage(game.wiki);
}

/** Fills an element with the game's cover, or a styled placeholder when there isn't one. */
function paintCover(el, game) {
  el.innerHTML = `<span class="cover-fallback">${esc(game.title)}</span>`;
  gameCoverUrl(game).then((url) => {
    if (!url) return;
    const img = new Image();
    img.alt = `${game.title} cover art`;
    img.draggable = false;
    img.onload = () => {
      // Wide images (logos) are shown whole instead of cropped.
      if (img.naturalWidth > img.naturalHeight * 1.05) el.classList.add("is-logo");
      el.replaceChildren(img);
    };
    img.src = url;
  });
}

/* ---------- Carousel ---------- */

function renderGameCard(game) {
  const card = document.createElement("div");
  card.className = "game-card";
  card.id = `game-card-${game.id}`;
  card.setAttribute("aria-label", game.title);
  card.innerHTML = `<div class="game-card__art"></div><div class="game-card__label">${esc(game.title)}</div>`;
  paintCover(card.querySelector(".game-card__art"), game);
  return card;
}

const carousel = new Carousel($("#carousel-stage"), GAMES, {
  renderCard: renderGameCard,
  onSelect: showGame,
  onFrontChange: (game) => {
    $("#front-title").textContent = game.title;
  },
});
$("#prev-game").addEventListener("click", () => carousel.step(-1));
$("#next-game").addEventListener("click", () => carousel.step(1));
$("#select-game").addEventListener("click", () => carousel.select(carousel.frontIndex));

/* ---------- Game detail + recommendations ---------- */

async function showGame(game) {
  state.game = game;
  history.replaceState(null, "", `#${game.id}`);
  const requestId = ++state.requestId;

  const detail = $("#game-detail");
  detail.hidden = false;
  paintCover($("#detail-cover"), game);
  $("#detail-meta").textContent = [game.year, game.studio, game.pick && `${game.pick}'s pick`].filter(Boolean).join(" · ");
  $("#detail-title").textContent = game.title;
  $("#detail-synopsis").textContent = game.synopsis;
  $("#books-for").textContent = game.title;
  $("#detail-tags").innerHTML = [
    ["Genres", game.tags],
    ["Themes", game.themes],
    ["Tropes", game.tropes],
    ["Gameplay", game.gameplay ?? []], // shown for context only; not used to match books
  ]
    .filter(([, list]) => list.length)
    .map(([label, list]) => `<div><dt>${label}</dt><dd class="chips">${list.map((t) => `<span class="chip${label === "Gameplay" ? " is-gameplay" : ""}">${esc(t)}</span>`).join("")}</dd></div>`)
    .join("");

  $("#books-status").textContent = "Searching Open Library…";
  $("#book-row").innerHTML = Array.from({ length: 6 }, () => `<div class="book-card is-skeleton"><div class="book-card__cover-wrap"><div class="book-card__cover"></div></div><div class="line"></div><div class="line short"></div></div>`).join("");
  detail.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const books = await recommendBooks(game);
    if (requestId !== state.requestId) return; // user picked another game meanwhile
    state.books = books;
    renderBooks(books);
    $("#books-status").textContent = books.length
      ? `Top ${books.length} matches, ranked by shared tags, rating, and how many people read or want to read them.`
      : "No matching books found. Try adding more subjects for this game in js/data/games.js.";
  } catch (err) {
    if (requestId !== state.requestId) return;
    console.error(err);
    $("#book-row").innerHTML = "";
    $("#books-status").textContent = "Couldn't reach Open Library. Check your connection and pick the game again.";
  }
}

function renderBooks(books) {
  const row = $("#book-row");
  row.innerHTML = books
    .map((b, i) => {
      // one tag per matched game term first, then unmatched tags; show the main 3
      const tags = [...(b.keyTags ?? b.matchedTags), ...b.tags.filter((t) => !b.matchedTags.includes(t))].slice(0, 3);
      return `
        <button class="book-card" type="button" data-book="${i}">
          <span class="book-card__cover-wrap">
            <img class="book-card__cover" src="${coverUrl(b.coverId, "M")}" alt="" loading="lazy" />
          </span>
          <span class="book-card__title">${esc(b.title)}</span>
          <span class="book-card__author">${esc(b.authors[0] ?? "Unknown author")}</span>
          <span class="chips">${tags.map((t) => `<span class="chip${b.matchedTags.includes(t) ? " is-match" : ""}">${esc(t)}</span>`).join("")}</span>
        </button>`;
    })
    .join("");
}

$("#book-row").addEventListener("click", (e) => {
  const card = e.target.closest("[data-book]");
  if (card) openBook(state.books[Number(card.dataset.book)]);
});

/* ---------- Book popup ---------- */

async function openBook(book) {
  state.openBook = book;
  const modal = $("#book-modal");
  $("#book-modal-cover").src = coverUrl(book.coverId, "L");
  $("#book-modal-cover").alt = `Cover of ${book.title}`;
  $("#book-modal-title").textContent = book.title;
  $("#book-modal-author").textContent = book.authors.length ? `by ${book.authors.slice(0, 3).join(", ")}` : "Unknown author";

  // Books opened from the drawer come from our database, which doesn't store Open Library's
  // popularity numbers, so any stat we don't have is simply left out.
  const stats = [
    ["Rating", book.ratingAverage ? `${book.ratingAverage.toFixed(2)} (${fmt.format(book.ratingCount)})` : book.readingLogCount == null ? null : "No ratings yet"],
    ["Readers", book.readingLogCount == null ? null : fmt.format(book.readingLogCount)],
    ["Want to read", book.wantToReadCount == null ? null : fmt.format(book.wantToReadCount)],
    ["First published", book.year ?? "—"],
    ["Pages", book.pages ?? "—"],
  ].filter(([, v]) => v !== null);
  $("#book-modal-stats").innerHTML = stats
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${k === "Rating" && book.ratingAverage ? `<span class="rating-value"><img src="img/star.png" alt="" aria-hidden="true" />${esc(v)}</span>` : esc(v)}</dd></div>`)
    .join("");
  $("#book-modal-tags").innerHTML = (book.tags ?? [])
    .map((t) => `<span class="chip${book.matchedTags?.includes(t) ? " is-match" : ""}">${esc(t)}</span>`)
    .join("");
  $("#book-modal-links").innerHTML = storeLinks(book)
    .map((l) => `<a class="btn btn-ghost" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} <img class="link-arrow" src="img/arrow.png" alt="" aria-hidden="true" /></a>`)
    .join("");
  updateSaveButton();

  const desc = $("#book-modal-desc");
  desc.innerHTML = `<p class="muted">Loading synopsis…</p>`;
  modal.showModal();

  try {
    const work = await getWork(book.key);
    if (state.openBook !== book) return;
    const text = cleanDescription(work.description);
    desc.innerHTML = text
      ? text.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("")
      : `<p class="muted">No synopsis on Open Library yet.</p>`;
  } catch {
    if (state.openBook === book) desc.innerHTML = `<p class="muted">Couldn't load the synopsis.</p>`;
  }
}

/** My library entry for this Open Library book, if I've saved it (on any shelf). */
function entryFor(book) {
  return book?.key ? state.entries.find((e) => e.book.olKey === book.key) : undefined;
}
const wantEntries = () => state.entries.filter((e) => e.shelf === "want");

function updateSaveButton() {
  const entry = entryFor(state.openBook);
  const btn = $("#save-book-btn");
  btn.querySelector("img").src = entry ? "img/heartFill.png" : "img/heartLine.png";
  btn.querySelector("span").textContent = !entry ? "Save to Want to read" : entry.shelf === "want" ? "Saved" : `On your ${store.shelfLabel(entry.shelf)} shelf`;
  btn.classList.toggle("is-saved", Boolean(entry));
}

$("#save-book-btn").addEventListener("click", () => toggleSave(state.openBook));

async function refreshLibrary() {
  state.entries = await store.getLibrary();
  updateSaveButton();
  renderSavedList();
}

// Heart: not saved → POST it to Want to read. Saved → DELETE the entry (tap again to undo).
async function toggleSave(book) {
  const btn = $("#save-book-btn");
  btn.disabled = true;
  try {
    const entry = entryFor(book);
    if (entry) {
      await store.removeEntry(entry._id);
      toast(`Removed “${book.title}”`);
    } else {
      await store.addOpenLibraryBook(book, "want", state.game);
      toast(`Saved “${book.title}” to Want to read`);
    }
    await refreshLibrary();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Want to read drawer ---------- */

/** Turn a saved entry back into the shape the book popup expects. */
function entryToPopupBook(entry) {
  const b = entry.book;
  return { key: b.olKey, title: b.title, authors: b.authors, year: b.year, pages: b.pages, coverId: b.coverId, tags: b.subjects ?? [], matchedTags: [] };
}
const gameTitle = (id) => GAMES.find((g) => g.id === id)?.title;

function renderSavedList() {
  const want = wantEntries();
  $("#saved-count").textContent = want.length;
  const list = $("#saved-list");
  const footer = `<p class="drawer-footer"><a class="btn btn-pixel" href="library.html">Open my library <img class="link-arrow" src="img/arrow.png" alt="" aria-hidden="true" /></a></p>`;
  if (!want.length) {
    list.innerHTML = `<p class="muted">Nothing here yet. Open a book and tap “Save to Want to read”.</p>${footer}`;
    return;
  }
  list.innerHTML =
    want
      .map((e) => {
        const cover = store.bookCover(e.book, "S");
        const from = gameTitle(e.savedFromGame);
        return `
      <div class="saved-item">
        <button class="saved-item__main" type="button" data-open="${e._id}">
          <span class="saved-item__cover-wrap">
            ${cover ? `<img src="${esc(cover)}" alt="" />` : ""}
          </span>
          <span>
            <strong>${esc(e.book.title)}</strong>
            <span class="muted">${esc(e.book.authors[0] ?? "")}${from ? ` · for ${esc(from)}` : ""}</span>
          </span>
        </button>
        <button class="icon-btn" type="button" data-remove="${e._id}" aria-label="Remove ${esc(e.book.title)}">
          <img src="img/exitButton.png" alt="" aria-hidden="true" />
        </button>
      </div>`;
      })
      .join("") + footer;
}

$("#saved-list").addEventListener("click", async (e) => {
  const target = e.target.closest("button");
  if (!target) return;
  const entry = state.entries.find((x) => x._id === (target.dataset.open ?? target.dataset.remove));
  if (!entry) return;
  if (target.dataset.open) {
    if (!entry.book.olKey) {
      location.href = "library.html"; // hand-added books are managed on the library page
      return;
    }
    $("#list-modal").close();
    openBook(entryToPopupBook(entry));
  } else {
    try {
      await store.removeEntry(entry._id);
      toast(`Removed “${entry.book.title}”`);
      await refreshLibrary();
    } catch (err) {
      toast(err.message);
    }
  }
});

$("#my-list-btn").addEventListener("click", () => {
  renderSavedList();
  $("#list-modal").showModal();
});

/* ---------- Dialogs + toast ---------- */

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (e) => {
    // close on the × button or a click on the backdrop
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

renderSavedList();
refreshLibrary().catch((err) => {
  console.error(err);
  toast("Couldn't reach your library. Is the server running?");
});

// Deep links: index.html#signalis opens that game directly.
const linked = GAMES.findIndex((g) => g.id === location.hash.slice(1));
if (linked >= 0) carousel.select(linked);
