// The Ledger — single-file ES module.
//
// State lives in `state`. Mutations re-render via render().
// All dynamic values pass through escapeHtml/escapeAttr before being
// inserted into innerHTML, so the innerHTML use here is safe for the
// local YAML data we control.

const YAML_URL = "bullets.yaml";
const LS_SELECTED = "rb.selected";
const LS_VARIANTS = "rb.variants";
const SEARCH_DEBOUNCE_MS = 150;
const MOBILE_BREAKPOINT = 900;

const state = {
  bullets: [],
  byId: new Map(),
  allTags: [],
  allCompanies: [],
  allRoles: [],
  activeTags: new Set(),
  activeCompanies: new Set(),
  activeRoles: new Set(),
  query: "",
  selectedIds: [],
  variantIndex: new Map(),
  dragId: null,
  loaded: false,
};

// ---------- DOM refs ----------

const $ = (id) => document.getElementById(id);
const els = {
  list: $("bullet-list"),
  selectedList: $("selected-list"),
  selectedEmpty: $("selected-empty"),
  selectedPanel: $("selected-panel"),
  selectedToggle: $("selected-toggle"),
  selectedToggleCount: $("selected-toggle-count"),
  selectedClose: $("selected-overlay-close"),
  copyAll: $("copy-all"),
  clearSelection: $("clear-selection"),
  search: $("search"),
  tagChips: $("tag-chips"),
  companyChips: $("company-chips"),
  roleChips: $("role-chips"),
  rowCompanies: $("row-companies"),
  rowRoles: $("row-roles"),
  counter: $("counter"),
  error: $("error"),
  clearFilters: $("clear-filters"),
};

// ---------- Boot ----------

loadBullets().catch((err) => showError(err));

async function loadBullets() {
  try {
    const res = await fetch(YAML_URL, { cache: "no-cache" });
    if (!res.ok) {
      throw new Error(`Could not fetch bullets.yaml (HTTP ${res.status}).`);
    }
    const text = await res.text();

    if (typeof window.jsyaml === "undefined") {
      throw new Error("YAML library failed to load. Check your network or CDN block list.");
    }

    let parsed;
    try {
      parsed = window.jsyaml.load(text);
    } catch (yamlErr) {
      throw new Error(`YAML parse error: ${yamlErr.message || yamlErr}`);
    }

    if (!Array.isArray(parsed)) {
      throw new Error("bullets.yaml must be a YAML list (top-level array).");
    }

    const seen = new Set();
    const clean = [];
    for (const b of parsed) {
      if (!b || typeof b !== "object") continue;
      if (!b.id || typeof b.id !== "string") {
        console.warn("Skipping bullet without a string `id`:", b);
        continue;
      }
      if (!b.text || typeof b.text !== "string") {
        console.warn(`Skipping bullet "${b.id}" — missing string \`text\`.`);
        continue;
      }
      if (seen.has(b.id)) {
        console.warn(`Duplicate bullet id "${b.id}" — keeping the first occurrence.`);
        continue;
      }
      seen.add(b.id);
      const tags = Array.isArray(b.tags) ? b.tags.filter((t) => typeof t === "string") : [];
      const variants = Array.isArray(b.variants)
        ? b.variants.filter((v) => typeof v === "string")
        : [];
      clean.push({ ...b, tags, variants });
    }

    state.bullets = clean;
    state.byId = new Map(clean.map((b) => [b.id, b]));
    state.allTags = buildSet(clean, (b) => b.tags);
    state.allCompanies = buildSet(clean, (b) => (b.company ? [b.company] : []));
    state.allRoles = buildSet(clean, (b) => (b.role ? [b.role] : []));

    restoreFromStorage();

    state.loaded = true;
    hideError();
    attachListeners();
    render();
    // Allow the enter animation only for the first paint, then disable it
    // so subsequent re-renders (filter, search) don't flash.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => document.body.classList.add("is-initialized"));
    });
  } catch (err) {
    showError(err);
    throw err;
  }
}

function buildSet(bullets, pluck) {
  const set = new Set();
  for (const b of bullets) for (const v of pluck(b)) if (v) set.add(v);
  return [...set].sort((a, b) => String(a).localeCompare(String(b)));
}

function restoreFromStorage() {
  try {
    const raw = localStorage.getItem(LS_SELECTED);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        state.selectedIds = arr.filter((id) => state.byId.has(id));
      }
    }
  } catch (_) { /* ignore */ }

  try {
    const raw = localStorage.getItem(LS_VARIANTS);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        for (const [id, idx] of Object.entries(obj)) {
          const b = state.byId.get(id);
          if (!b) continue;
          const total = 1 + b.variants.length;
          const n = Number(idx);
          if (Number.isInteger(n) && n >= 0 && n < total) {
            state.variantIndex.set(id, n);
          }
        }
      }
    }
  } catch (_) { /* ignore */ }
}

function persist() {
  try {
    localStorage.setItem(LS_SELECTED, JSON.stringify(state.selectedIds));
    const obj = {};
    for (const [id, idx] of state.variantIndex.entries()) {
      if (idx && idx > 0) obj[id] = idx;
    }
    localStorage.setItem(LS_VARIANTS, JSON.stringify(obj));
  } catch (_) { /* ignore */ }
}

// ---------- Selectors ----------

function currentText(bullet) {
  const idx = state.variantIndex.get(bullet.id) || 0;
  if (idx === 0) return bullet.text.trim();
  const v = bullet.variants[idx - 1];
  return typeof v === "string" ? v.trim() : bullet.text.trim();
}

function matches(bullet, query, activeTags, activeCompanies, activeRoles) {
  // Tags: AND across selected chips (bullet must have ALL).
  if (activeTags.size > 0) {
    for (const t of activeTags) if (!bullet.tags.includes(t)) return false;
  }
  // Company: OR within group (bullet's company must be in selection if any selected).
  if (activeCompanies.size > 0 && !activeCompanies.has(bullet.company)) return false;
  // Role: OR within group.
  if (activeRoles.size > 0 && !activeRoles.has(bullet.role)) return false;
  // Search: substring on text + variants.
  if (query) {
    const haystack = [bullet.text, ...(bullet.variants || [])].join("\n").toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

function filtered() {
  return state.bullets.filter((b) =>
    matches(b, state.query, state.activeTags, state.activeCompanies, state.activeRoles),
  );
}

// ---------- Render ----------

function render() {
  renderTagChips();
  renderCompanyChips();
  renderRoleChips();
  renderBulletList();
  renderSelectedPanel();
  renderCounter();
  renderClearFilters();
  renderSelectedToggle();
}

function renderCounter() {
  const total = state.bullets.length;
  const shown = filtered().length;
  els.counter.innerHTML = `<em>${shown}</em> <span class="masthead__counter-sep">/</span> ${total}`;
}

function renderClearFilters() {
  const has =
    state.query.length > 0 ||
    state.activeTags.size > 0 ||
    state.activeCompanies.size > 0 ||
    state.activeRoles.size > 0;
  els.clearFilters.hidden = !has;
}

function renderTagChips() {
  els.tagChips.innerHTML = state.allTags
    .map((tag) => chipMarkup(tag, state.activeTags.has(tag), "tag"))
    .join("");
}

function renderCompanyChips() {
  if (state.allCompanies.length === 0) {
    els.rowCompanies.hidden = true;
    return;
  }
  els.rowCompanies.hidden = false;
  els.companyChips.innerHTML = state.allCompanies
    .map((c) => chipMarkup(c, state.activeCompanies.has(c), "company"))
    .join("");
}

function renderRoleChips() {
  if (state.allRoles.length === 0) {
    els.rowRoles.hidden = true;
    return;
  }
  els.rowRoles.hidden = false;
  els.roleChips.innerHTML = state.allRoles
    .map((r) => chipMarkup(r, state.activeRoles.has(r), "role"))
    .join("");
}

function chipMarkup(value, active, kind) {
  return `<button type="button" class="chip${active ? " chip--active" : ""}" data-${kind}="${escapeAttr(value)}" aria-pressed="${active ? "true" : "false"}">${escapeHtml(value)}</button>`;
}

function renderBulletList() {
  const items = filtered();
  if (items.length === 0) {
    els.list.innerHTML = `<li class="empty-state">No entries match this combination. Loosen a filter, or clear them all.</li>`;
    return;
  }
  els.list.innerHTML = items.map(renderBulletRow).join("");
}

function renderBulletRow(b, i) {
  const isSelected = state.selectedIds.includes(b.id);
  const variantIdx = state.variantIndex.get(b.id) || 0;
  const totalVariants = 1 + b.variants.length;
  const text = currentText(b);

  const tagsHtml = b.tags
    .map((t) => {
      const active = state.activeTags.has(t);
      return `<button type="button" class="chip chip--inline${active ? " chip--active" : ""}" data-tag="${escapeAttr(t)}" aria-pressed="${active ? "true" : "false"}">${escapeHtml(t)}</button>`;
    })
    .join("");

  const variantToggle =
    totalVariants > 1
      ? `<button type="button" class="bullet__variant-toggle" data-bullet-id="${escapeAttr(b.id)}" aria-label="Cycle phrasing (${variantIdx + 1} of ${totalVariants})">v.${variantIdx + 1}/${totalVariants}</button>`
      : "";

  const metaPieces = [];
  if (b.company) metaPieces.push(`<span class="bullet__meta-co">${escapeHtml(b.company)}</span>`);
  if (b.role) metaPieces.push(escapeHtml(b.role));
  if (b.year) metaPieces.push(escapeHtml(String(b.year)));
  const meta = metaPieces.length
    ? `<div class="bullet__meta">${metaPieces.join('<span class="bullet__meta-sep">·</span>')}</div>`
    : "";

  const hint = isSelected ? "drafted ✓" : "click to draft";

  // Card is keyboard-focusable (tabindex=0) and toggles via Space/Enter,
  // but does NOT use role="button" because it contains real <button> elements
  // (tag chips, variant toggle, copy) — nested buttons are invalid ARIA.
  // The visual selected state + aria-pressed communicates the toggle state.
  return `<li class="bullet${isSelected ? " bullet--selected" : ""}"
    data-bullet-id="${escapeAttr(b.id)}"
    tabindex="0"
    aria-pressed="${isSelected ? "true" : "false"}"
    aria-label="Toggle draft: ${escapeAttr(text)}"
    style="--row:${i + 1}">
  <div class="bullet__body">
    <p class="bullet__text">${escapeHtml(text)}</p>
    ${meta}
    <div class="bullet__row">
      <div class="bullet__tags">${tagsHtml}</div>
      <div class="bullet__actions">
        <span class="bullet__select-hint" aria-hidden="true">${hint}</span>
        ${variantToggle}
        <button type="button" class="bullet__copy" data-bullet-id="${escapeAttr(b.id)}">Copy</button>
      </div>
    </div>
  </div>
</li>`;
}

function renderSelectedPanel() {
  const ids = state.selectedIds;
  els.selectedEmpty.hidden = ids.length > 0;
  if (ids.length === 0) {
    els.selectedList.innerHTML = "";
    return;
  }
  els.selectedList.innerHTML = ids
    .map((id) => {
      const b = state.byId.get(id);
      if (!b) return "";
      const text = currentText(b);
      return `<li class="selected-item" draggable="true" data-bullet-id="${escapeAttr(id)}">
  <span class="selected-item__text">${escapeHtml(text)}</span>
  <button type="button" class="selected-item__remove" data-bullet-id="${escapeAttr(id)}" aria-label="Remove from selection">×</button>
</li>`;
    })
    .join("");
}

function renderSelectedToggle() {
  els.selectedToggleCount.textContent = String(state.selectedIds.length);
}

// ---------- Mutations ----------

function toggleTag(tag) {
  if (state.activeTags.has(tag)) state.activeTags.delete(tag);
  else state.activeTags.add(tag);
  render();
}

function toggleCompany(c) {
  if (state.activeCompanies.has(c)) state.activeCompanies.delete(c);
  else state.activeCompanies.add(c);
  render();
}

function toggleRole(r) {
  if (state.activeRoles.has(r)) state.activeRoles.delete(r);
  else state.activeRoles.add(r);
  render();
}

function toggleSelected(id) {
  if (!state.byId.has(id)) return;
  const i = state.selectedIds.indexOf(id);
  if (i >= 0) state.selectedIds.splice(i, 1);
  else state.selectedIds.push(id);
  persist();
  // Targeted update — don't rebuild the bullet list (it would replay the
  // enter animation and flash the page).
  updateBulletSelectionVisuals(id);
  renderSelectedPanel();
  renderSelectedToggle();
}

function cycleVariant(id) {
  const b = state.byId.get(id);
  if (!b) return;
  const total = 1 + b.variants.length;
  if (total <= 1) return;
  const cur = state.variantIndex.get(id) || 0;
  state.variantIndex.set(id, (cur + 1) % total);
  persist();
  // Targeted update — swap the visible text and variant label in place;
  // mirror into the drafted panel if the bullet is currently drafted.
  updateBulletVariantVisuals(id);
  if (state.selectedIds.includes(id)) renderSelectedPanel();
}

function updateBulletSelectionVisuals(id) {
  const card = els.list.querySelector(`.bullet[data-bullet-id="${cssEscape(id)}"]`);
  if (!card) return;
  const isSelected = state.selectedIds.includes(id);
  card.classList.toggle("bullet--selected", isSelected);
  card.setAttribute("aria-pressed", isSelected ? "true" : "false");
  const hint = card.querySelector(".bullet__select-hint");
  if (hint) hint.textContent = isSelected ? "drafted ✓" : "click to draft";
}

function updateBulletVariantVisuals(id) {
  const b = state.byId.get(id);
  if (!b) return;
  const card = els.list.querySelector(`.bullet[data-bullet-id="${cssEscape(id)}"]`);
  if (!card) return;
  const textEl = card.querySelector(".bullet__text");
  if (textEl) textEl.textContent = currentText(b);
  const variantBtn = card.querySelector(".bullet__variant-toggle");
  if (variantBtn) {
    const idx = state.variantIndex.get(id) || 0;
    const total = 1 + b.variants.length;
    variantBtn.textContent = `v.${idx + 1}/${total}`;
    variantBtn.setAttribute("aria-label", `Cycle phrasing (${idx + 1} of ${total})`);
  }
}

function cssEscape(s) {
  return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function clearFilters() {
  state.activeTags.clear();
  state.activeCompanies.clear();
  state.activeRoles.clear();
  state.query = "";
  els.search.value = "";
  render();
}

function clearSelection() {
  state.selectedIds = [];
  persist();
  // Same reasoning as toggleSelected — avoid the full rebuild flash.
  for (const card of els.list.querySelectorAll(".bullet--selected")) {
    card.classList.remove("bullet--selected");
    card.setAttribute("aria-pressed", "false");
    const hint = card.querySelector(".bullet__select-hint");
    if (hint) hint.textContent = "click to draft";
  }
  renderSelectedPanel();
  renderSelectedToggle();
}

// ---------- Clipboard ----------

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

function flashCopied(btn, copiedLabel = "Copied") {
  const original = btn.dataset.original || btn.innerHTML;
  btn.dataset.original = original;
  btn.textContent = copiedLabel;
  btn.classList.add("is-copied");
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(() => {
    btn.innerHTML = original;
    btn.classList.remove("is-copied");
  }, 1100);
}

// ---------- Errors ----------

function showError(err) {
  const msg = err && err.message ? err.message : String(err);
  els.error.hidden = false;
  els.error.textContent = msg;
  els.counter.textContent = "";
  console.error(err);
}
function hideError() {
  els.error.hidden = true;
  els.error.textContent = "";
}

// ---------- Listeners ----------

function attachListeners() {
  // Search (debounced).
  let timer = null;
  els.search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.query = els.search.value.trim().toLowerCase();
      render();
    }, SEARCH_DEBOUNCE_MS);
  });

  // Filter chip rows.
  els.tagChips.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (btn) toggleTag(btn.dataset.tag);
  });
  els.companyChips.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (btn) toggleCompany(btn.dataset.company);
  });
  els.roleChips.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (btn) toggleRole(btn.dataset.role);
  });

  // Clear filters.
  els.clearFilters.addEventListener("click", clearFilters);

  // Bullet list — whole card clickable to toggle selection,
  // EXCEPT clicks on internal interactive elements (chips, copy, variant).
  els.list.addEventListener("click", async (e) => {
    // Inline tag chips — toggle that tag filter.
    const chipBtn = e.target.closest(".chip--inline");
    if (chipBtn) {
      e.stopPropagation();
      toggleTag(chipBtn.dataset.tag);
      return;
    }
    // Variant cycler.
    const variantBtn = e.target.closest(".bullet__variant-toggle");
    if (variantBtn) {
      e.stopPropagation();
      cycleVariant(variantBtn.dataset.bulletId);
      return;
    }
    // Copy button.
    const copyBtn = e.target.closest(".bullet__copy");
    if (copyBtn) {
      e.stopPropagation();
      const id = copyBtn.dataset.bulletId;
      const b = state.byId.get(id);
      if (!b) return;
      const ok = await copyText(currentText(b));
      if (ok) flashCopied(copyBtn);
      return;
    }
    // Otherwise: clicks anywhere on the card toggle selection.
    const card = e.target.closest(".bullet");
    if (card && card.dataset.bulletId) {
      toggleSelected(card.dataset.bulletId);
    }
  });

  // Keyboard: Space/Enter on a focused card toggles selection.
  els.list.addEventListener("keydown", (e) => {
    const card = e.target.closest(".bullet");
    if (!card) return;
    // Don't hijack key events on inner buttons.
    if (e.target !== card) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      toggleSelected(card.dataset.bulletId);
    }
  });

  // Selected panel.
  els.selectedList.addEventListener("click", (e) => {
    const remove = e.target.closest(".selected-item__remove");
    if (remove) toggleSelected(remove.dataset.bulletId);
  });

  // Drag-and-drop reorder.
  els.selectedList.addEventListener("dragstart", (e) => {
    const li = e.target.closest(".selected-item");
    if (!li) return;
    state.dragId = li.dataset.bulletId;
    li.classList.add("is-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", state.dragId); } catch (_) {}
    }
  });
  els.selectedList.addEventListener("dragend", (e) => {
    const li = e.target.closest(".selected-item");
    if (li) li.classList.remove("is-dragging");
    state.dragId = null;
  });
  els.selectedList.addEventListener("dragover", (e) => {
    if (!state.dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const target = e.target.closest(".selected-item");
    if (!target || target.dataset.bulletId === state.dragId) return;
    const fromIdx = state.selectedIds.indexOf(state.dragId);
    const toIdx = state.selectedIds.indexOf(target.dataset.bulletId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    state.selectedIds.splice(fromIdx, 1);
    state.selectedIds.splice(toIdx, 0, state.dragId);
    persist();
    renderSelectedPanel();
  });
  els.selectedList.addEventListener("drop", (e) => {
    if (state.dragId) e.preventDefault();
  });

  // Copy all.
  els.copyAll.addEventListener("click", async () => {
    if (state.selectedIds.length === 0) return;
    const lines = state.selectedIds
      .map((id) => state.byId.get(id))
      .filter(Boolean)
      .map((b) => `• ${currentText(b)}`);
    const ok = await copyText(lines.join("\n"));
    if (ok) flashCopied(els.copyAll, "Copied ✓");
  });

  els.clearSelection.addEventListener("click", clearSelection);

  // Mobile overlay.
  els.selectedToggle.addEventListener("click", () => openSelectedOverlay());
  els.selectedClose.addEventListener("click", () => closeSelectedOverlay());

  window.addEventListener("resize", () => {
    if (window.innerWidth >= MOBILE_BREAKPOINT) closeSelectedOverlay();
  });
}

function openSelectedOverlay() {
  els.selectedPanel.classList.add("is-open");
  els.selectedToggle.setAttribute("aria-expanded", "true");
  document.body.classList.add("overlay-open");
}
function closeSelectedOverlay() {
  els.selectedPanel.classList.remove("is-open");
  els.selectedToggle.setAttribute("aria-expanded", "false");
  document.body.classList.remove("overlay-open");
}

// ---------- Utils ----------

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function escapeAttr(s) { return escapeHtml(s); }
