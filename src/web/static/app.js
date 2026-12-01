/* Dyt. Aydan Bilgin — iOS Native Sağlık (Minimal) Uygulama Mantığı */

const TURKISH_MONTHS_SHORT = [
  "Oca", "Şub", "Mar", "Nis", "May", "Haz",
  "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
];

const TURKISH_MONTHS_FULL = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

const STORAGE_KEYS = {
  folders: "aydan_folders_v2",
  articleFolders: "aydan_article_folders_v2",
  notes: "aydan_diet_notes_v1",
  theme: "aydan_theme_v1",
  offlineCache: "aydan_offline_articles_v2",
  legacyBookmarks: "aydan_diet_bookmarks_v1",
};

const DEFAULT_FOLDERS = ["Favorilerim", "PKOS Danışanları", "Sunum Kaynakları"];
const PAGE_SIZE = 20;

const state = {
  staticMode: false,
  allArticles: [],
  filteredArticles: [],
  meta: {},
  segment: "newest", // newest | featured | week
  category: "Tümü",
  dateRange: "all",
  evidenceLevel: "Tümü",
  source: "Tümü",
  subTag: "",
  query: "",
  foldersView: false,
  activeFolder: "Tümü",
  visibleCount: PAGE_SIZE,
  openNotes: new Set(),
  folders: [],
  articleFolders: {}, // { articleId: ["Favorilerim", ...] }
  notes: {},
  citationArticle: null,
  assignArticleId: null,
  deferredInstallPrompt: null,
};

const els = {
  recipientTitle: document.getElementById("recipientTitle"),
  headerMeta: document.getElementById("headerMeta"),
  liveScanBtn: document.getElementById("liveScanBtn"),
  settingsBtn: document.getElementById("settingsBtn"),
  desktopFoldersBtn: document.getElementById("desktopFoldersBtn"),
  desktopFavCount: document.getElementById("desktopFavCount"),
  desktopDigestBtn: document.getElementById("desktopDigestBtn"),
  filterSheetBtn: document.getElementById("filterSheetBtn"),
  activeFilterDot: document.getElementById("activeFilterDot"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  themeIconMoon: document.getElementById("themeIconMoon"),
  themeIconSun: document.getElementById("themeIconSun"),
  installAppBtn: document.getElementById("installAppBtn"),
  categoryPills: document.getElementById("categoryPills"),
  offlineBanner: document.getElementById("offlineBanner"),
  folderBar: document.getElementById("folderBar"),
  folderChips: document.getElementById("folderChips"),
  createFolderBtn: document.getElementById("createFolderBtn"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  resultsCount: document.getElementById("resultsCount"),
  activeFilterChips: document.getElementById("activeFilterChips"),
  articlesContainer: document.getElementById("articlesContainer"),
  loadMoreWrap: document.getElementById("loadMoreWrap"),
  loadMoreBtn: document.getElementById("loadMoreBtn"),
  scrollTopBtn: document.getElementById("scrollTopBtn"),
  tabExplore: document.getElementById("tabExplore"),
  tabFolders: document.getElementById("tabFolders"),
  mobileFavBadge: document.getElementById("mobileFavBadge"),
  tabDigest: document.getElementById("tabDigest"),
  tabRefresh: document.getElementById("tabRefresh"),
  tabInstall: document.getElementById("tabInstall"),
  filterSheet: document.getElementById("filterSheet"),
  dateRangeFilter: document.getElementById("dateRangeFilter"),
  evidenceFilter: document.getElementById("evidenceFilter"),
  sourceFilter: document.getElementById("sourceFilter"),
  subTagPicker: document.getElementById("subTagPicker"),
  resetFiltersSheetBtn: document.getElementById("resetFiltersSheetBtn"),
  citationModal: document.getElementById("citationModal"),
  citationApaText: document.getElementById("citationApaText"),
  citationVancouverText: document.getElementById("citationVancouverText"),
  copyApaBtn: document.getElementById("copyApaBtn"),
  copyVancouverBtn: document.getElementById("copyVancouverBtn"),
  folderAssignModal: document.getElementById("folderAssignModal"),
  folderAssignArticleTitle: document.getElementById("folderAssignArticleTitle"),
  folderAssignList: document.getElementById("folderAssignList"),
  newFolderInput: document.getElementById("newFolderInput"),
  addFolderConfirmBtn: document.getElementById("addFolderConfirmBtn"),
  digestModal: document.getElementById("digestModal"),
  digestLimit: document.getElementById("digestLimit"),
  digestPreviewText: document.getElementById("digestPreviewText"),
  shareDigestBtn: document.getElementById("shareDigestBtn"),
  installModal: document.getElementById("installModal"),
  settingsModal: document.getElementById("settingsModal"),
  settingsForm: document.getElementById("settingsForm"),
  inputRecipient: document.getElementById("inputRecipient"),
  inputGeminiKey: document.getElementById("inputGeminiKey"),
  inputGeminiModel: document.getElementById("inputGeminiModel"),
  geminiKeyHint: document.getElementById("geminiKeyHint"),
  toast: document.getElementById("toast"),
};

// ==================== YARDIMCILAR ====================

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer = null;
function showToast(msg, isError = false) {
  els.toast.textContent = msg;
  els.toast.classList.toggle("toast-error", isError);
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3400);
}

function getCutoffIso(days) {
  const dt = new Date();
  dt.setDate(dt.getDate() - Number(days));
  return dt.toISOString().slice(0, 10);
}

function isRecentStudy(dateStr) {
  return Boolean(dateStr && dateStr >= getCutoffIso(7));
}

function formatDateShort(dateStr) {
  const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || "";
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (dateStr > todayIso) {
    return `${TURKISH_MONTHS_SHORT[monthIdx]} ${year} (Erken)`;
  }
  const currentYear = new Date().getFullYear();
  return year === currentYear
    ? `${day} ${TURKISH_MONTHS_SHORT[monthIdx]}`
    : `${day} ${TURKISH_MONTHS_SHORT[monthIdx]} ${year}`;
}

function formatUpdatedLabel(isoStr) {
  if (!isoStr) return "";
  try {
    const dt = new Date(isoStr);
    const now = new Date();
    const sameDay = dt.toDateString() === now.toDateString();
    const hhmm = dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (sameDay) return `Bugün ${hhmm}`;
    return `${dt.getDate()} ${TURKISH_MONTHS_SHORT[dt.getMonth()]} ${hhmm}`;
  } catch {
    return "";
  }
}

function evidenceClass(level) {
  const l = (level || "").toLowerCase();
  if (l.includes("kılavuz")) return "ev-guideline";
  if (l.includes("meta") || l.includes("şemsiye")) return "ev-meta";
  if (l.includes("sistematik") || l.includes("cochrane")) return "ev-sys";
  return "ev-rct";
}

function shortEvidenceLabel(level) {
  if (!level) return "Hakemli";
  if (level === "Randomize Kontrollü Çalışma") return "RKÇ";
  return level;
}

// ==================== TEMA & PWA ====================

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  els.themeIconMoon?.classList.toggle("hidden", isDark);
  els.themeIconSun?.classList.toggle("hidden", !isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", isDark ? "#0e1110" : "#0f5e4d");
  saveJson(STORAGE_KEYS.theme, theme);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const isStandalonePwa =
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

if (isStandalonePwa) {
  els.installAppBtn?.classList.add("hidden");
  els.tabInstall?.classList.add("hidden");
  const tabbar = document.querySelector(".ios-tabbar");
  if (tabbar) tabbar.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
});

function updateOnlineStatus() {
  els.offlineBanner?.classList.toggle("hidden", navigator.onLine !== false);
}
window.addEventListener("online", () => {
  updateOnlineStatus();
  showToast("İnternet bağlantısı geri geldi.");
});
window.addEventListener("offline", () => {
  updateOnlineStatus();
  showToast("Çevrimdışı mod: önbellekteki çalışmalar gösteriliyor.");
});
updateOnlineStatus();

// ==================== KLASÖR & NOT YÖNETİMİ ====================

function initUserLocalData() {
  const savedFolders = loadJson(STORAGE_KEYS.folders, null);
  state.folders = Array.isArray(savedFolders) && savedFolders.length
    ? savedFolders
    : [...DEFAULT_FOLDERS];

  state.articleFolders = loadJson(STORAGE_KEYS.articleFolders, {});
  state.notes = loadJson(STORAGE_KEYS.notes, {});

  // Eski favori verilerini otomatik olarak "Favorilerim" klasörüne aktar
  const legacyBm = loadJson(STORAGE_KEYS.legacyBookmarks, {});
  let migrated = false;
  Object.keys(legacyBm).forEach((aid) => {
    if (legacyBm[aid] && !(state.articleFolders[aid] && state.articleFolders[aid].length)) {
      state.articleFolders[aid] = ["Favorilerim"];
      migrated = true;
    }
  });
  if (migrated) saveJson(STORAGE_KEYS.articleFolders, state.articleFolders);
}

function getFoldersForArticle(articleId) {
  return state.articleFolders[articleId] || [];
}

function getTotalSavedCount() {
  return Object.values(state.articleFolders).filter((arr) => Array.isArray(arr) && arr.length > 0).length;
}

function toggleArticleInFolder(articleId, folderName) {
  const current = new Set(getFoldersForArticle(articleId));
  if (current.has(folderName)) current.delete(folderName);
  else current.add(folderName);
  const next = Array.from(current);
  if (next.length) state.articleFolders[articleId] = next;
  else delete state.articleFolders[articleId];
  saveJson(STORAGE_KEYS.articleFolders, state.articleFolders);
  updateSavedBadges();
}

function addNewFolder(name) {
  const cleaned = String(name || "").trim();
  if (!cleaned) return null;
  if (!state.folders.includes(cleaned)) {
    state.folders.push(cleaned);
    saveJson(STORAGE_KEYS.folders, state.folders);
  }
  renderFolderChips();
  return cleaned;
}

function updateSavedBadges() {
  const count = getTotalSavedCount();
  [els.desktopFavCount, els.mobileFavBadge].forEach((badge) => {
    if (!badge) return;
    badge.textContent = count;
    badge.classList.toggle("hidden", count <= 0);
  });
}

function renderFolderChips() {
  const counts = { Tümü: getTotalSavedCount() };
  state.folders.forEach((f) => { counts[f] = 0; });
  Object.values(state.articleFolders).forEach((list) => {
    (list || []).forEach((f) => {
      counts[f] = (counts[f] || 0) + 1;
    });
  });

  const allTabs = ["Tümü", ...state.folders];
  els.folderChips.innerHTML = allTabs
    .map(
      (name) => `
      <button class="cat-chip ${state.activeFolder === name ? "active" : ""}" data-folder="${escapeHtml(name)}">
        ${escapeHtml(name)} (${counts[name] || 0})
      </button>`
    )
    .join("");
}

// ==================== KAYNAKÇA (APA 7 & VANCOUVER) ====================

function formatApaCitation(art) {
  const year = (art.published_date || "").slice(0, 4) || "t.y.";
  const authors = (art.authors || []).length
    ? art.authors.slice(0, 3).join(", ") + (art.authors.length > 3 ? ", et al." : "")
    : art.source || "Yazar belirtilmemiş";
  const doiPart = art.doi ? ` https://doi.org/${art.doi}` : art.url ? ` ${art.url}` : "";
  return `${authors} (${year}). ${art.title}. ${art.journal}.${doiPart}`;
}

function formatVancouverCitation(art) {
  const year = (art.published_date || "").slice(0, 4) || "";
  const authors = (art.authors || []).length
    ? art.authors.slice(0, 3).join(", ") + (art.authors.length > 3 ? ", et al" : "")
    : art.source || "";
  const doiPart = art.doi ? ` doi:${art.doi}.` : "";
  const pmidPart = art.pmid ? ` PMID: ${art.pmid}.` : "";
  return `${authors}. ${art.title}. ${art.journal}. ${year}.${doiPart}${pmidPart}`.trim();
}

function openCitationModal(art) {
  state.citationArticle = art;
  els.citationApaText.textContent = formatApaCitation(art);
  els.citationVancouverText.textContent = formatVancouverCitation(art);
  els.citationModal.classList.remove("hidden");
}

// ==================== HATA BİLDİR (SIFIR SUNUCU GITHUB ISSUE) ====================

function buildErrorReportUrl(art) {
  const repo = state.meta.repo_url || "https://github.com/yagib98/PubMed_Diet";
  const title = encodeURIComponent(`Özet Düzeltme Talebi: ${(art.title_tr || art.title).slice(0, 65)}`);
  const body = encodeURIComponent(
    `Makale ID: ${art.id}\n` +
      `Türkçe Başlık: ${art.title_tr || art.title}\n` +
      `Orijinal Kaynak: ${art.url || "-"}\n` +
      `Prompt Sürümü: ${art.prompt_version || "v2.0"}\n\n` +
      `Gözlenen hata / düzeltme notu:\n- `
  );
  return `${repo}/issues/new?title=${title}&body=${body}`;
}

// ==================== FİLTRELEME & SIRALAMA ====================

function renderSubTagPicker() {
  const counts = {};
  state.allArticles.forEach((a) => {
    (a.tags || []).forEach((t) => {
      counts[t] = (counts[t] || 0) + 1;
    });
  });
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14);

  els.subTagPicker.innerHTML = sorted
    .map(
      ([tag, cnt]) => `
      <button type="button" class="cat-chip ${state.subTag === tag ? "active" : ""}" data-subtag="${escapeHtml(tag)}">
        #${escapeHtml(tag)} (${cnt})
      </button>`
    )
    .join("");
}

function updateActiveFilterIndicators() {
  const chips = [];
  if (state.dateRange !== "all") chips.push({ key: "dateRange", label: `Son ${state.dateRange} Gün` });
  if (state.evidenceLevel !== "Tümü") chips.push({ key: "evidenceLevel", label: state.evidenceLevel });
  if (state.source !== "Tümü") chips.push({ key: "source", label: state.source });
  if (state.subTag) chips.push({ key: "subTag", label: `#${state.subTag}` });

  els.activeFilterDot?.classList.toggle("hidden", chips.length === 0);
  els.activeFilterChips.innerHTML = chips
    .map((c) => `<button class="filter-tag" data-clear="${c.key}">${escapeHtml(c.label)} ×</button>`)
    .join("");
}

function applyFiltersAndRender(resetPage = true) {
  if (resetPage) state.visibleCount = PAGE_SIZE;
  updateActiveFilterIndicators();
  updateSavedBadges();

  els.folderBar.classList.toggle("hidden", !state.foldersView);
  els.desktopFoldersBtn?.classList.toggle("active", state.foldersView);
  els.tabExplore?.classList.toggle("active", !state.foldersView);
  els.tabFolders?.classList.toggle("active", state.foldersView);
  if (state.foldersView) renderFolderChips();

  let items = [...state.allArticles];

  if (state.foldersView) {
    items = items.filter((a) => {
      const assigned = getFoldersForArticle(a.id);
      if (state.activeFolder === "Tümü") return assigned.length > 0;
      return assigned.includes(state.activeFolder);
    });
  }

  if (state.segment === "week") {
    const cutoff = getCutoffIso(7);
    items = items.filter((a) => (a.published_date || "") >= cutoff);
  }

  if (state.category !== "Tümü") {
    items = items.filter((a) => a.category === state.category);
  }

  if (state.dateRange !== "all") {
    const cutoff = getCutoffIso(state.dateRange);
    items = items.filter((a) => (a.published_date || "") >= cutoff);
  }

  if (state.evidenceLevel !== "Tümü") {
    const needle = state.evidenceLevel.toLowerCase();
    items = items.filter((a) => (a.evidence_level || "").toLowerCase().includes(needle));
  }

  if (state.source !== "Tümü") {
    items = items.filter((a) => a.source === state.source);
  }

  if (state.subTag) {
    items = items.filter((a) => (a.tags || []).includes(state.subTag));
  }

  if (state.query.trim()) {
    const q = state.query.trim().toLowerCase();
    items = items.filter((a) => {
      const note = state.notes[a.id] || a.user_note || "";
      return [
        a.title_tr,
        a.title,
        a.journal,
        a.population,
        a.intervention,
        a.key_finding,
        a.clinical_takeaway,
        a.limitations,
        (a.tags || []).join(" "),
        note,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }

  items.sort((a, b) => {
    if (state.segment === "featured") {
      return (
        (Number(b.importance_score || 0) - Number(a.importance_score || 0)) ||
        (Number(b.evidence_score || 0) - Number(a.evidence_score || 0)) ||
        String(b.published_date || "").localeCompare(String(a.published_date || ""))
      );
    }
    return (
      String(b.published_date || "").localeCompare(String(a.published_date || "")) ||
      (Number(b.importance_score || 0) - Number(a.importance_score || 0)) ||
      (Number(b.evidence_score || 0) - Number(a.evidence_score || 0))
    );
  });

  state.filteredArticles = items;
  renderCards();
}

function renderHeaderMeta() {
  const count = state.allArticles.length;
  const updated = formatUpdatedLabel(state.meta.updated_at);
  els.recipientTitle.textContent = state.meta.recipient_name || "Dyt. Aydan Bilgin";
  els.headerMeta.textContent = updated
    ? `${count} çalışma · ${updated}`
    : `${count} kanıta dayalı çalışma`;
}

// ==================== KART RENDER (SIFIR EMOJİ, PICO) ====================

function renderCards() {
  const list = state.filteredArticles;
  const visible = list.slice(0, state.visibleCount);

  if (state.foldersView) {
    els.resultsCount.textContent = `${state.activeFolder} · ${list.length} çalışma`;
  } else {
    els.resultsCount.textContent =
      list.length === visible.length
        ? `${list.length} çalışma`
        : `${list.length} çalışmadan ilk ${visible.length} tanesi`;
  }

  if (!list.length) {
    els.loadMoreWrap.classList.add("hidden");
    els.articlesContainer.innerHTML = state.foldersView
      ? `
        <div class="empty-state">
          <h3>Bu klasörde henüz kayıtlı çalışma yok</h3>
          <p>Çalışma kartlarındaki yer imi simgesine dokunarak dilediğiniz klasöre ekleyebilirsiniz.</p>
          <button class="btn-primary btn-compact" id="backToExploreBtn">Keşfet Akışına Dön</button>
        </div>
      `
      : `
        <div class="empty-state">
          <h3>Seçili filtrelere uygun çalışma bulunamadı</h3>
          <p>Arama kelimesini değiştirebilir veya aktif filtreleri temizleyebilirsiniz.</p>
          <button class="btn-outline btn-compact" id="resetEmptyBtn">Filtreleri Temizle</button>
        </div>
      `;
    document.getElementById("backToExploreBtn")?.addEventListener("click", () => {
      state.foldersView = false;
      applyFiltersAndRender();
    });
    document.getElementById("resetEmptyBtn")?.addEventListener("click", resetAllFilters);
    return;
  }

  els.articlesContainer.innerHTML = visible
    .map((art) => {
      const assignedFolders = getFoldersForArticle(art.id);
      const isSaved = assignedFolders.length > 0;
      const userNote = state.notes[art.id] || art.user_note || "";
      const isNoteOpen = state.openNotes.has(art.id);
      const fresh = isRecentStudy(art.published_date);
      const title = art.title_tr || art.title;
      const year = (art.published_date || "").slice(0, 4);

      const picoRows = [];
      if (art.population) {
        picoRows.push(`<div class="pico-row"><span class="pico-key">Popülasyon</span><span class="pico-val">${escapeHtml(art.population)}</span></div>`);
      }
      if (art.intervention) {
        picoRows.push(`<div class="pico-row"><span class="pico-key">Müdahale</span><span class="pico-val">${escapeHtml(art.intervention)}</span></div>`);
      }
      if (art.key_finding) {
        picoRows.push(`<div class="pico-row"><span class="pico-key">Bulgu</span><span class="pico-val">${escapeHtml(art.key_finding)}</span></div>`);
      }
      if (art.clinical_takeaway) {
        picoRows.push(`<div class="pico-row pico-practice"><span class="pico-key">Pratik Not</span><span class="pico-val">${escapeHtml(art.clinical_takeaway)}</span></div>`);
      }
      if (art.limitations) {
        picoRows.push(`<div class="pico-row pico-limit"><span class="pico-key">Kısıtlılık</span><span class="pico-val">${escapeHtml(art.limitations)}</span></div>`);
      }

      const tagsHtml = [
        ...assignedFolders.map((f) => `<span class="folder-tag">${escapeHtml(f)}</span>`),
        ...(art.tags || []).map(
          (t) => `<button class="sub-tag" data-action="filter-tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
        ),
      ].join("");

      return `
        <article class="study-card" data-id="${escapeHtml(art.id)}">
          <div class="card-meta-top">
            <div class="card-meta-left">
              <span class="ev-pill ${evidenceClass(art.evidence_level)}">${escapeHtml(shortEvidenceLabel(art.evidence_level))}</span>
              <span class="cat-label">${escapeHtml(art.category)}</span>
            </div>
            <div class="card-meta-right">
              <span class="date-label ${fresh ? "is-fresh" : ""}">${escapeHtml(formatDateShort(art.published_date))}</span>
              <button class="save-icon-btn ${isSaved ? "saved" : ""}" data-action="open-folder-assign" aria-label="Klasöre kaydet" title="Klasöre kaydet">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </button>
            </div>
          </div>

          <h3 class="study-title">${escapeHtml(title)}</h3>
          <p class="study-journal">${escapeHtml(art.journal)} · ${escapeHtml(art.source)}${year ? ` · ${escapeHtml(year)}` : ""}</p>

          <div class="pico-grid">${picoRows.join("")}</div>

          ${tagsHtml ? `<div class="card-tags-row">${tagsHtml}</div>` : ""}

          ${userNote && !isNoteOpen ? `<div class="saved-note"><strong>Not:</strong> ${escapeHtml(userNote)}</div>` : ""}

          ${
            isNoteOpen
              ? `
                <div class="note-editor">
                  <textarea class="note-textarea" placeholder="Danışan pratiği veya sunum için kısa notunuz...">${escapeHtml(userNote)}</textarea>
                  <div class="note-editor-actions">
                    <button class="btn-outline btn-compact" data-action="close-note">Vazgeç</button>
                    <button class="btn-primary btn-compact" data-action="save-note">Kaydet</button>
                  </div>
                </div>
              `
              : ""
          }

          <div class="card-actions">
            <div class="card-actions-left">
              <button class="card-action-btn" data-action="citation">Kaynakça</button>
              <button class="card-action-btn" data-action="open-note">${userNote ? "Notu Düzenle" : "Not"}</button>
              <button class="card-action-btn" data-action="share">Paylaş</button>
              <a class="card-action-btn" href="${escapeHtml(buildErrorReportUrl(art))}" target="_blank" rel="noopener">Hata Bildir</a>
            </div>
            ${
              art.url
                ? `<a class="card-read-link" href="${escapeHtml(art.url)}" target="_blank" rel="noopener">Yayına Git →</a>`
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");

  const remaining = list.length - visible.length;
  if (remaining > 0) {
    els.loadMoreWrap.classList.remove("hidden");
    els.loadMoreBtn.textContent = `Daha Fazla Göster (${remaining} çalışma daha)`;
  } else {
    els.loadMoreWrap.classList.add("hidden");
  }
}

// ==================== PAYLAŞIM, BÜLTEN & DEEP LINK ====================

function buildShareText(art) {
  const deepLink = `${window.location.origin}${window.location.pathname}#calisma=${encodeURIComponent(art.id)}`;
  const lines = [
    `*${art.title_tr || art.title}*`,
    `${art.evidence_level} · ${art.category} · ${art.journal}`,
  ];
  if (art.population) lines.push(`Popülasyon: ${art.population}`);
  if (art.intervention) lines.push(`Müdahale: ${art.intervention}`);
  if (art.key_finding) lines.push(`Bulgu: ${art.key_finding}`);
  if (art.clinical_takeaway) lines.push(`Klinik Not: ${art.clinical_takeaway}`);
  if (art.url) lines.push(`Kaynak: ${art.url}`);
  lines.push(`Uygulamada Aç: ${deepLink}`);
  return lines.join("\n");
}

function buildDigestText(limit) {
  const top = state.allArticles.slice(0, limit);
  const recipient = state.meta.recipient_name || "Dyt. Aydan Bilgin";
  const now = new Date();
  const dateLabel = `${now.getDate()} ${TURKISH_MONTHS_FULL[now.getMonth()]} ${now.getFullYear()}`;
  const header =
    `*Günlük Kanıta Dayalı Beslenme Bülteni*\n` +
    `${recipient} · ${dateLabel}\n` +
    `Kaynaklar: PubMed · ScienceDirect · Europe PMC\n` +
    `────────────────────\n\n`;
  const body = top.map((art, i) => `${i + 1}. ${buildShareText(art)}`).join("\n\n");
  return (
    header +
    body +
    `\n\n────────────────────\nBilgilendirme amaçlıdır; bireysel tıbbi tanı veya tedavi yerine geçmez.`
  );
}

async function shareOrCopy(title, text) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast("Panoya kopyalandı.");
  } catch {
    showToast("Kopyalama başarısız oldu.", true);
  }
}

function focusDeepLinkedArticle() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#calisma=")) return;
  const targetId = decodeURIComponent(hash.slice("#calisma=".length));
  if (!targetId) return;
  const idx = state.filteredArticles.findIndex((a) => a.id === targetId);
  if (idx === -1) return;
  if (idx >= state.visibleCount) {
    state.visibleCount = idx + 5;
    renderCards();
  }
  const el = Array.from(els.articlesContainer.querySelectorAll(".study-card")).find(
    (c) => c.dataset.id === targetId
  );
  if (el) {
    el.classList.add("is-highlighted");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el.classList.remove("is-highlighted"), 4000);
  }
}
window.addEventListener("hashchange", focusDeepLinkedArticle);

// ==================== KLASÖR ATAMA MODALI ====================

function openFolderAssignModal(art) {
  state.assignArticleId = art.id;
  els.folderAssignArticleTitle.textContent = art.title_tr || art.title;
  renderFolderAssignList();
  els.folderAssignModal.classList.remove("hidden");
}

function renderFolderAssignList() {
  const assigned = new Set(getFoldersForArticle(state.assignArticleId));
  els.folderAssignList.innerHTML = state.folders
    .map(
      (f) => `
      <button type="button" class="folder-check-row ${assigned.has(f) ? "checked" : ""}" data-assign-folder="${escapeHtml(f)}">
        <span>${escapeHtml(f)}</span>
        <span>${assigned.has(f) ? "Kayıtlı" : "+ Ekle"}</span>
      </button>`
    )
    .join("");
}

// ==================== VERİ YÜKLEME & YENİLEME ====================

async function loadStaticArchive(showSuccessToast = false) {
  try {
    const res = await fetch(`./data/articles.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Veri alınamadı");
    const payload = await res.json();
    state.meta = payload.meta || {};
    state.allArticles = payload.articles || [];
    saveJson(STORAGE_KEYS.offlineCache, payload);
    if (showSuccessToast) showToast(`Güncel: ${state.allArticles.length} Türkçe çalışma yüklendi.`);
  } catch {
    const cached = loadJson(STORAGE_KEYS.offlineCache, null);
    if (cached && Array.isArray(cached.articles)) {
      state.meta = cached.meta || {};
      state.allArticles = cached.articles;
      showToast("Çevrimdışı önbellekten yüklendi.");
    } else {
      showToast("Çalışmalar yüklenemedi. İnternet bağlantınızı kontrol edin.", true);
    }
  }
  renderHeaderMeta();
  renderSubTagPicker();
  applyFiltersAndRender();
}

async function loadFromLocalApi(showSuccessToast = false) {
  const [statsRes, artsRes] = await Promise.all([
    fetch("/api/stats"),
    fetch("/api/articles?ai_only=true&limit=300"),
  ]);
  const stats = await statsRes.json();
  const arts = await artsRes.json();
  state.meta = {
    recipient_name: stats.recipient_name,
    updated_at: stats.last_scan?.scanned_at || "",
    repo_url: "https://github.com/yagib98/PubMed_Diet",
  };
  state.allArticles = arts.articles || [];
  renderHeaderMeta();
  renderSubTagPicker();
  applyFiltersAndRender();
  if (showSuccessToast) showToast("Veriler güncellendi.");
}

async function triggerRefresh() {
  if (state.staticMode) {
    showToast("Güncellemeler kontrol ediliyor...");
    await loadStaticArchive(true);
    return;
  }
  showToast("Kaynaklar canlı taranıyor...");
  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days_back: 7, max_ai_articles: 12, run_ai: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Tarama başarısız.");
    await loadFromLocalApi(false);
    showToast(`Tamamlandı: ${data.new_added} yeni çalışma (${data.ai_summarized} özetlendi).`);
  } catch (err) {
    showToast(err.message || "Tarama başarısız.", true);
  }
}

function resetAllFilters() {
  state.category = "Tümü";
  state.dateRange = "all";
  state.evidenceLevel = "Tümü";
  state.source = "Tümü";
  state.subTag = "";
  state.query = "";
  state.segment = "newest";
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  els.dateRangeFilter.value = "all";
  els.evidenceFilter.value = "Tümü";
  els.sourceFilter.value = "Tümü";
  document.querySelectorAll(".seg-btn").forEach((b) =>
    b.classList.toggle("active", b.dataset.segment === "newest")
  );
  els.categoryPills.querySelectorAll(".cat-chip").forEach((c) =>
    c.classList.toggle("active", c.dataset.category === "Tümü")
  );
  renderSubTagPicker();
  applyFiltersAndRender();
}

function closeSheet(id) {
  document.getElementById(id)?.classList.add("hidden");
}

async function handleInstallClick() {
  if (state.deferredInstallPrompt) {
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    if (outcome === "accepted") showToast("Uygulama ana ekranınıza eklendi.");
    return;
  }
  els.installModal.classList.remove("hidden");
}

// ==================== OLAY DİNLEYİCİLERİ ====================

document.querySelectorAll("[data-close]").forEach((el) => {
  el.addEventListener("click", () => closeSheet(el.dataset.close));
});

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.segment = btn.dataset.segment;
    applyFiltersAndRender();
  });
});

els.categoryPills.addEventListener("click", (e) => {
  const chip = e.target.closest(".cat-chip");
  if (!chip) return;
  els.categoryPills.querySelectorAll(".cat-chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.category = chip.dataset.category;
  applyFiltersAndRender();
});

els.folderChips.addEventListener("click", (e) => {
  const chip = e.target.closest(".cat-chip");
  if (!chip) return;
  state.activeFolder = chip.dataset.folder;
  applyFiltersAndRender();
});

els.createFolderBtn.addEventListener("click", () => {
  const name = window.prompt("Yeni klasör adı (ör. Gebelik Diyabeti):");
  if (name && addNewFolder(name)) {
    state.activeFolder = name.trim();
    applyFiltersAndRender();
    showToast(`"${name.trim()}" klasörü oluşturuldu.`);
  }
});

els.folderAssignList.addEventListener("click", (e) => {
  const row = e.target.closest("[data-assign-folder]");
  if (!row || !state.assignArticleId) return;
  const folderName = row.dataset.assignFolder;
  toggleArticleInFolder(state.assignArticleId, folderName);
  renderFolderAssignList();
  applyFiltersAndRender(false);
});

els.addFolderConfirmBtn.addEventListener("click", () => {
  const name = addNewFolder(els.newFolderInput.value);
  if (!name) return;
  els.newFolderInput.value = "";
  if (state.assignArticleId) {
    toggleArticleInFolder(state.assignArticleId, name);
    renderFolderAssignList();
    applyFiltersAndRender(false);
  }
  showToast(`"${name}" klasörü eklendi.`);
});

let searchTimer = null;
els.searchInput.addEventListener("input", () => {
  els.clearSearchBtn.classList.toggle("hidden", !els.searchInput.value);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = els.searchInput.value;
    applyFiltersAndRender();
  }, 180);
});

els.clearSearchBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  state.query = "";
  applyFiltersAndRender();
});

els.filterSheetBtn.addEventListener("click", () => {
  renderSubTagPicker();
  els.filterSheet.classList.remove("hidden");
});

els.dateRangeFilter.addEventListener("change", () => {
  state.dateRange = els.dateRangeFilter.value;
  applyFiltersAndRender();
});

els.evidenceFilter.addEventListener("change", () => {
  state.evidenceLevel = els.evidenceFilter.value;
  applyFiltersAndRender();
});

els.sourceFilter.addEventListener("change", () => {
  state.source = els.sourceFilter.value;
  applyFiltersAndRender();
});

els.subTagPicker.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-subtag]");
  if (!chip) return;
  const tag = chip.dataset.subtag;
  state.subTag = state.subTag === tag ? "" : tag;
  renderSubTagPicker();
  applyFiltersAndRender();
});

els.resetFiltersSheetBtn.addEventListener("click", () => {
  resetAllFilters();
  closeSheet("filterSheet");
});

els.activeFilterChips.addEventListener("click", (e) => {
  const tag = e.target.closest("[data-clear]");
  if (!tag) return;
  const k = tag.dataset.clear;
  if (k === "dateRange") { state.dateRange = "all"; els.dateRangeFilter.value = "all"; }
  if (k === "evidenceLevel") { state.evidenceLevel = "Tümü"; els.evidenceFilter.value = "Tümü"; }
  if (k === "source") { state.source = "Tümü"; els.sourceFilter.value = "Tümü"; }
  if (k === "subTag") { state.subTag = ""; }
  applyFiltersAndRender();
});

els.articlesContainer.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const card = el.closest(".study-card");
  if (!card) return;
  const aid = card.dataset.id;
  const art = state.filteredArticles.find((a) => a.id === aid);
  if (!art) return;
  const action = el.dataset.action;

  if (action === "open-folder-assign") {
    openFolderAssignModal(art);
  } else if (action === "citation") {
    openCitationModal(art);
  } else if (action === "share") {
    await shareOrCopy(art.title_tr || art.title, buildShareText(art));
  } else if (action === "filter-tag") {
    const t = el.dataset.tag;
    state.subTag = state.subTag === t ? "" : t;
    applyFiltersAndRender();
  } else if (action === "open-note") {
    state.openNotes.add(aid);
    renderCards();
  } else if (action === "close-note") {
    state.openNotes.delete(aid);
    renderCards();
  } else if (action === "save-note") {
    const textarea = card.querySelector(".note-textarea");
    const val = (textarea ? textarea.value : "").trim();
    if (val) state.notes[aid] = val;
    else delete state.notes[aid];
    saveJson(STORAGE_KEYS.notes, state.notes);
    if (!state.staticMode) {
      fetch(`/api/articles/${encodeURIComponent(aid)}/note`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: val }),
      }).catch(() => {});
    }
    state.openNotes.delete(aid);
    renderCards();
    showToast("Klinik not kaydedildi.");
  }
});

els.copyApaBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(els.citationApaText.textContent);
  showToast("APA 7 kaynakçası kopyalandı.");
});

els.copyVancouverBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(els.citationVancouverText.textContent);
  showToast("Vancouver kaynakçası kopyalandı.");
});

function openDigest() {
  els.digestModal.classList.remove("hidden");
  els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5));
}

els.desktopDigestBtn.addEventListener("click", openDigest);
els.tabDigest.addEventListener("click", openDigest);
els.digestLimit.addEventListener("change", () => {
  els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5));
});
els.shareDigestBtn.addEventListener("click", () => {
  shareOrCopy("Günlük Beslenme Bülteni", els.digestPreviewText.textContent);
});

els.desktopFoldersBtn.addEventListener("click", () => {
  state.foldersView = !state.foldersView;
  applyFiltersAndRender();
});
els.tabExplore.addEventListener("click", () => {
  state.foldersView = false;
  applyFiltersAndRender();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
els.tabFolders.addEventListener("click", () => {
  state.foldersView = true;
  applyFiltersAndRender();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
els.tabRefresh.addEventListener("click", triggerRefresh);
els.liveScanBtn.addEventListener("click", triggerRefresh);
els.installAppBtn.addEventListener("click", handleInstallClick);
els.tabInstall.addEventListener("click", handleInstallClick);

els.themeToggleBtn.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(cur === "dark" ? "light" : "dark");
});

els.loadMoreBtn.addEventListener("click", () => {
  state.visibleCount += PAGE_SIZE;
  renderCards();
});

els.scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
window.addEventListener("scroll", () => {
  els.scrollTopBtn.classList.toggle("hidden", window.scrollY < 450);
});

els.settingsBtn.addEventListener("click", async () => {
  els.settingsModal.classList.remove("hidden");
  const res = await fetch("/api/settings");
  const data = await res.json();
  els.inputRecipient.value = data.recipient_name || "Dyt. Aydan Bilgin";
  els.inputGeminiKey.value = "";
  els.inputGeminiModel.value = data.gemini_model || "gemini-3.5-flash";
  els.geminiKeyHint.textContent = data.gemini_configured
    ? `Kayıtlı anahtar aktif (${data.gemini_key_masked})`
    : "Henüz anahtar tanımlanmadı.";
});

els.settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    recipient_name: els.inputRecipient.value,
    gemini_model: els.inputGeminiModel.value,
  };
  if (els.inputGeminiKey.value.trim()) payload.gemini_api_key = els.inputGeminiKey.value.trim();
  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    closeSheet("settingsModal");
    showToast("Ayarlar kaydedildi.");
  }
});

// ==================== BAŞLATMA ====================

(async function init() {
  initUserLocalData();
  applyTheme(loadJson(STORAGE_KEYS.theme, "light"));

  try {
    const probe = await fetch("/api/stats");
    if (!probe.ok) throw new Error("Static");
    state.staticMode = false;
    els.liveScanBtn.classList.remove("hidden");
    els.settingsBtn.classList.remove("hidden");
    await loadFromLocalApi(false);
  } catch {
    state.staticMode = true;
    await loadStaticArchive(false);
  }
  focusDeepLinkedArticle();
})();
