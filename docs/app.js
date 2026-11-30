const TURKISH_MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

const LOCAL_BOOKMARKS_KEY = "aydan_diet_bookmarks_v1";
const LOCAL_NOTES_KEY = "aydan_diet_notes_v1";
const PAGE_SIZE = 20;

const state = {
  staticMode: false,
  staticAllArticles: [],
  staticMeta: null,
  category: "Tümü",
  dateRange: "all",
  evidenceLevel: "Tümü",
  source: "Tümü",
  sortBy: "newest",
  query: "",
  bookmarkedOnly: false,
  showUntranslated: false,
  articles: [],
  visibleCount: PAGE_SIZE,
  geminiConfigured: false,
  totalArticles: 0,
  aiSummarizedCount: 0,
  expandedOriginals: new Set(),
  openNotes: new Set(),
  deferredInstallPrompt: null,
};

const els = {
  recipientTitle: document.getElementById("recipientTitle"),
  statAi: document.getElementById("statAi"),
  statSources: document.getElementById("statSources"),
  statSecondLabel: document.getElementById("statSecondLabel"),
  statSecondValue: document.getElementById("statSecondValue"),
  statSecondMeta: document.getElementById("statSecondMeta"),
  statBookmarked: document.getElementById("statBookmarked"),
  statLastScan: document.getElementById("statLastScan"),
  statAutoMeta: document.getElementById("statAutoMeta"),
  offlineBanner: document.getElementById("offlineBanner"),
  geminiBanner: document.getElementById("geminiBanner"),
  articlesContainer: document.getElementById("articlesContainer"),
  resultsCount: document.getElementById("resultsCount"),
  searchInput: document.getElementById("searchInput"),
  dateRangeFilter: document.getElementById("dateRangeFilter"),
  evidenceFilter: document.getElementById("evidenceFilter"),
  sourceFilter: document.getElementById("sourceFilter"),
  sortFilter: document.getElementById("sortFilter"),
  categoryPills: document.getElementById("categoryPills"),
  bookmarkToggle: document.getElementById("bookmarkToggle"),
  showUntranslatedToggle: document.getElementById("showUntranslatedToggle"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  daysBackSelect: document.getElementById("daysBackSelect"),
  liveScanGroup: document.getElementById("liveScanGroup"),
  scanBtn: document.getElementById("scanBtn"),
  staticRefreshBtn: document.getElementById("staticRefreshBtn"),
  mobileRefreshPill: document.getElementById("mobileRefreshPill"),
  mobileRefreshText: document.getElementById("mobileRefreshText"),
  translateMoreBtn: document.getElementById("translateMoreBtn"),
  installAppBtn: document.getElementById("installAppBtn"),
  digestBtn: document.getElementById("digestBtn"),
  settingsBtn: document.getElementById("settingsBtn"),
  bannerSettingsBtn: document.getElementById("bannerSettingsBtn"),
  loadMoreWrap: document.getElementById("loadMoreWrap"),
  loadMoreBtn: document.getElementById("loadMoreBtn"),
  scrollTopBtn: document.getElementById("scrollTopBtn"),
  tabHome: document.getElementById("tabHome"),
  tabFavorites: document.getElementById("tabFavorites"),
  tabFavBadge: document.getElementById("tabFavBadge"),
  tabDigest: document.getElementById("tabDigest"),
  tabRefresh: document.getElementById("tabRefresh"),
  tabInstall: document.getElementById("tabInstall"),
  digestModal: document.getElementById("digestModal"),
  digestLimit: document.getElementById("digestLimit"),
  digestPreviewText: document.getElementById("digestPreviewText"),
  shareDigestBtn: document.getElementById("shareDigestBtn"),
  settingsModal: document.getElementById("settingsModal"),
  installModal: document.getElementById("installModal"),
  settingsForm: document.getElementById("settingsForm"),
  inputRecipient: document.getElementById("inputRecipient"),
  inputGeminiKey: document.getElementById("inputGeminiKey"),
  inputGeminiModel: document.getElementById("inputGeminiModel"),
  inputElsevierKey: document.getElementById("inputElsevierKey"),
  inputNcbiEmail: document.getElementById("inputNcbiEmail"),
  geminiKeyHint: document.getElementById("geminiKeyHint"),
  elsevierHint: document.getElementById("elsevierHint"),
  toast: document.getElementById("toast"),
};

// PWA Service Worker & Yükleme Yönetimi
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
  const tabbar = document.querySelector(".mobile-tabbar");
  if (tabbar) tabbar.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
});

function loadLocalMap(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}

function saveLocalMap(key, obj) {
  try {
    localStorage.setItem(key, JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle("toast-error", isError);
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3800);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCutoffIso(days) {
  const dt = new Date();
  dt.setDate(dt.getDate() - Number(days));
  return dt.toISOString().slice(0, 10);
}

function isRecentStudy(dateStr) {
  if (!dateStr) return false;
  return dateStr >= getCutoffIso(7);
}

function formatDateTr(dateStr) {
  if (!dateStr) return "";
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (dateStr > todayIso) {
    return `${TURKISH_MONTHS[monthIdx]} ${year} Sayısı (Erken Çevrimiçi)`;
  }
  return `${day} ${TURKISH_MONTHS[monthIdx]} ${year}`;
}

function formatDateTimeTr(isoStr) {
  if (!isoStr) return "Henüz yapılmadı";
  try {
    const dt = new Date(isoStr);
    return dt.toLocaleString("tr-TR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

function evidenceBadgeClass(level) {
  const l = (level || "").toLowerCase();
  if (l.includes("kılavuz")) return "badge-evidence-guideline";
  if (l.includes("meta") || l.includes("cochrane") || l.includes("sistematik") || l.includes("şemsiye")) {
    return "badge-evidence-meta";
  }
  return "badge-evidence-rct";
}

function applyStaticLocalState() {
  const bms = loadLocalMap(LOCAL_BOOKMARKS_KEY);
  const notes = loadLocalMap(LOCAL_NOTES_KEY);
  state.staticAllArticles.forEach((art) => {
    art.is_bookmarked = Boolean(bms[art.id]);
    art.user_note = notes[art.id] || "";
  });
}

function syncMobileTabs() {
  els.tabHome?.classList.toggle("active", !state.bookmarkedOnly);
  els.tabFavorites?.classList.toggle("active", state.bookmarkedOnly);
  els.bookmarkToggle?.classList.toggle("active", state.bookmarkedOnly);

  const favCount = Number(els.statBookmarked.textContent || 0);
  if (els.tabFavBadge) {
    els.tabFavBadge.textContent = favCount;
    els.tabFavBadge.classList.toggle("hidden", favCount <= 0);
  }
}

function syncClearFiltersButton() {
  const hasFilter =
    state.category !== "Tümü" ||
    state.dateRange !== "all" ||
    state.evidenceLevel !== "Tümü" ||
    state.source !== "Tümü" ||
    Boolean(state.query.trim()) ||
    state.bookmarkedOnly;
  els.clearFiltersBtn?.classList.toggle("hidden", !hasFilter);
}

function updateStatsUI(data, recentCount = null) {
  state.geminiConfigured = Boolean(data.gemini_configured);
  state.totalArticles = Number(data.total_articles || 0);
  state.aiSummarizedCount = Number(data.ai_summarized_count || 0);

  els.recipientTitle.textContent = data.recipient_name || "Dyt. Aydan Bilgin";
  els.statAi.textContent = state.aiSummarizedCount;
  els.statBookmarked.textContent = data.bookmarked_count ?? 0;

  const src = data.by_source || {};
  els.statSources.textContent = `PubMed ${src.PubMed || 0} • ScienceDirect ${src.ScienceDirect || 0} • Europe PMC ${src["Europe PMC"] || 0}`;

  if (recentCount !== null) {
    els.statSecondLabel.textContent = "Son 7 Günde Yeni";
    els.statSecondValue.textContent = recentCount;
    els.statSecondMeta.textContent = "Bu haftanın güncel yayınları";
  } else {
    els.statSecondLabel.textContent = "Toplam Taranan";
    els.statSecondValue.textContent = state.totalArticles;
    els.statSecondMeta.textContent = "Son 1 yılın hakemli arşivi";
  }

  if (state.staticMode) {
    els.geminiBanner.classList.add("hidden");
    els.liveScanGroup.classList.add("hidden");
    els.staticRefreshBtn.classList.remove("hidden");
    els.settingsBtn.classList.add("hidden");
    els.translateMoreBtn.classList.add("hidden");
    els.showUntranslatedToggle.classList.add("hidden");
    els.statAutoMeta.textContent = "Her gün 08:00 & 18:00 otomatik";
    els.mobileRefreshText.textContent = `${state.aiSummarizedCount} Çalışma`;
  } else {
    els.staticRefreshBtn.classList.add("hidden");
    els.geminiBanner.classList.toggle("hidden", data.gemini_configured);
    els.statAutoMeta.textContent = data.gemini_configured
      ? "Canlı tarama + Türkçe özet aktif"
      : "Gemini anahtarı bekleniyor";
    els.mobileRefreshText.textContent = "Canlı Tara";

    const untranslatedCount = Math.max(0, state.totalArticles - state.aiSummarizedCount);
    els.showUntranslatedToggle.classList.toggle("hidden", untranslatedCount === 0);
    if (state.geminiConfigured && untranslatedCount > 0) {
      els.translateMoreBtn.classList.remove("hidden");
      els.translateMoreBtn.textContent = `✨ Türkçeleştir (+${Math.min(15, untranslatedCount)})`;
    } else {
      els.translateMoreBtn.classList.add("hidden");
    }
  }

  els.statLastScan.textContent = data.last_scan
    ? formatDateTimeTr(data.last_scan.scanned_at)
    : "Henüz yapılmadı";

  syncMobileTabs();
}

function computeStaticStats() {
  const bySource = {};
  let bookmarked = 0;
  let aiCount = 0;
  let recentCount = 0;
  state.staticAllArticles.forEach((a) => {
    bySource[a.source] = (bySource[a.source] || 0) + 1;
    if (a.is_bookmarked) bookmarked += 1;
    if (a.is_ai_summarized) aiCount += 1;
    if (isRecentStudy(a.published_date)) recentCount += 1;
  });
  return {
    stats: {
      recipient_name: state.staticMeta?.recipient_name || "Dyt. Aydan Bilgin",
      total_articles: state.staticMeta?.total_scanned || state.staticAllArticles.length,
      ai_summarized_count: aiCount,
      bookmarked_count: bookmarked,
      by_source: state.staticMeta?.by_source || bySource,
      gemini_configured: true,
      last_scan: state.staticMeta?.updated_at
        ? { scanned_at: state.staticMeta.updated_at }
        : null,
    },
    recentCount,
  };
}

async function fetchStats() {
  if (state.staticMode) {
    const { stats, recentCount } = computeStaticStats();
    updateStatsUI(stats, recentCount);
    return;
  }
  const res = await fetch("/api/stats");
  const data = await res.json();
  updateStatsUI(data, null);
}

function filterAndSortLocal(items) {
  let result = [...items];
  if (state.category !== "Tümü") {
    result = result.filter((a) => a.category === state.category);
  }
  if (state.dateRange !== "all") {
    const cutoff = getCutoffIso(state.dateRange);
    result = result.filter((a) => (a.published_date || "") >= cutoff);
  }
  if (state.evidenceLevel !== "Tümü") {
    const needle = state.evidenceLevel.toLowerCase();
    result = result.filter((a) => (a.evidence_level || "").toLowerCase().includes(needle));
  }
  if (state.source !== "Tümü") {
    result = result.filter((a) => a.source === state.source);
  }
  if (state.bookmarkedOnly) {
    result = result.filter((a) => a.is_bookmarked);
  }
  if (state.query.trim()) {
    const q = state.query.trim().toLowerCase();
    result = result.filter((a) =>
      [a.title_tr, a.title, a.journal, a.key_finding, a.clinical_takeaway, a.user_note]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }
  result.sort((a, b) => {
    if (state.sortBy === "evidence") {
      return (
        (b.importance_score - a.importance_score) ||
        (b.evidence_score - a.evidence_score) ||
        String(b.published_date).localeCompare(String(a.published_date))
      );
    }
    return (
      String(b.published_date).localeCompare(String(a.published_date)) ||
      (b.importance_score - a.importance_score) ||
      (b.evidence_score - a.evidence_score)
    );
  });
  return result;
}

async function fetchArticles(resetPage = true) {
  if (resetPage) state.visibleCount = PAGE_SIZE;
  syncClearFiltersButton();
  syncMobileTabs();

  if (state.staticMode) {
    state.articles = filterAndSortLocal(state.staticAllArticles);
    renderArticles();
    return;
  }

  const params = new URLSearchParams();
  if (state.category !== "Tümü") params.set("category", state.category);
  if (state.evidenceLevel !== "Tümü") params.set("evidence_level", state.evidenceLevel);
  if (state.source !== "Tümü") params.set("source", state.source);
  if (state.query.trim()) params.set("q", state.query.trim());
  if (state.bookmarkedOnly) params.set("bookmarked_only", "true");
  params.set("sort_by", state.sortBy);

  const onlyTurkish = !state.showUntranslated && state.aiSummarizedCount > 0;
  if (onlyTurkish) params.set("ai_only", "true");

  const res = await fetch(`/api/articles?${params.toString()}`);
  const data = await res.json();
  let items = data.articles || [];
  if (state.dateRange !== "all") {
    const cutoff = getCutoffIso(state.dateRange);
    items = items.filter((a) => (a.published_date || "") >= cutoff);
  }
  state.articles = items;
  renderArticles();
}

// Çevrimdışı (Offline) Durum Göstergesi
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

// Deep Link (#calisma=<id>) Desteği
function focusDeepLinkedArticle() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#calisma=")) return;
  const targetId = decodeURIComponent(hash.slice("#calisma=".length));
  if (!targetId) return;
  const idx = state.articles.findIndex((a) => a.id === targetId);
  if (idx === -1) return;
  if (idx >= state.visibleCount) {
    state.visibleCount = idx + 5;
    renderArticles();
  }
  const cardEl = Array.from(els.articlesContainer.querySelectorAll(".article-card")).find(
    (el) => el.dataset.id === targetId
  );
  if (cardEl) {
    cardEl.classList.add("is-highlighted");
    cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => cardEl.classList.remove("is-highlighted"), 4500);
  }
}
window.addEventListener("hashchange", focusDeepLinkedArticle);

function buildSingleShareText(art) {
  const title = art.title_tr || art.title;
  const deepLink = `${window.location.origin}${window.location.pathname}#calisma=${encodeURIComponent(art.id)}`;
  const lines = [
    `🩺 *${title}*`,
    `🏷️ _${art.category}_ | 🧬 _${art.evidence_level}_`,
    `📰 ${art.journal} (${art.source}) • ${formatDateTr(art.published_date)}`,
  ];
  if (art.key_finding) lines.push(`📌 *Özet:* ${art.key_finding}`);
  if (art.clinical_takeaway) lines.push(`🩺 *Klinik Not:* ${art.clinical_takeaway}`);
  if (art.user_note) lines.push(`📝 *Not:* ${art.user_note}`);
  if (art.url) lines.push(`🔗 Yayın: ${art.url}`);
  lines.push(`📱 Uygulamada Aç: ${deepLink}`);
  return lines.join("\n");
}

function buildDigestText(limit) {
  const sourceList = state.staticMode ? state.staticAllArticles : state.articles;
  const top = sourceList.slice(0, limit);
  const recipient = els.recipientTitle.textContent || "Dyt. Aydan Bilgin";
  const now = new Date();
  const dateLabel = `${now.getDate()} ${TURKISH_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const header =
    `🩺 *Günlük Kanıta Dayalı Beslenme Bülteni*\n` +
    `👩‍⚕️ ${recipient} • 📅 ${dateLabel}\n` +
    `🔬 *Kaynaklar:* PubMed • ScienceDirect • Europe PMC\n` +
    `────────────────────────\n\n`;
  const body = top
    .map((art, idx) => `*${idx + 1}.* ${buildSingleShareText(art).replace(/^🩺 /, "")}`)
    .join("\n\n");
  return header + body;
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
    showToast("Panoya kopyalandı — WhatsApp'a yapıştırabilirsiniz!");
  } catch {
    showToast("Paylaşım veya kopyalama başarısız oldu.", true);
  }
}

function renderArticles() {
  const list = state.articles;
  const visible = list.slice(0, state.visibleCount);

  els.resultsCount.textContent =
    list.length === visible.length
      ? `${list.length} Türkçe klinik çalışma`
      : `${list.length} çalışmadan ilk ${visible.length} tanesi gösteriliyor`;

  if (!list.length) {
    els.loadMoreWrap.classList.add("hidden");
    els.articlesContainer.innerHTML = state.bookmarkedOnly
      ? `
        <div class="empty-state">
          <div style="font-size: 2rem;">★</div>
          <h3>Henüz favori çalışmanız yok</h3>
          <p>Danışan görüşmelerinde saklamak istediğiniz çalışmaların sağ üstündeki <strong>☆</strong> yıldızına dokunarak kişisel klinik arşivinizi oluşturabilirsiniz.</p>
          <button class="btn btn-primary" id="backToAllBtn">Tüm Çalışmalara Dön</button>
        </div>
      `
      : `
        <div class="empty-state">
          <div style="font-size: 1.9rem;">🔎</div>
          <h3>Bu filtrelere uygun çalışma bulunamadı</h3>
          <p>Farklı bir zaman aralığı veya uzmanlık alanı seçebilirsiniz.</p>
          <button class="btn btn-secondary" id="resetEmptyFiltersBtn">Filtreleri Temizle</button>
        </div>
      `;

    document.getElementById("backToAllBtn")?.addEventListener("click", () => {
      state.bookmarkedOnly = false;
      fetchArticles();
    });
    document.getElementById("resetEmptyFiltersBtn")?.addEventListener("click", resetAllFilters);
    return;
  }

  els.articlesContainer.innerHTML = visible
    .map((art) => {
      const isTr = Boolean(art.is_ai_summarized && art.title_tr);
      const displayTitle = isTr ? art.title_tr : art.title;
      const authorsText =
        art.authors && art.authors.length ? art.authors.slice(0, 3).join(", ") : "";
      const isOrigOpen = state.expandedOriginals.has(art.id);
      const isNoteOpen = state.openNotes.has(art.id);
      const freshBadge = isRecentStudy(art.published_date)
        ? '<span class="badge badge-new">YENİ</span>'
        : "";

      return `
        <article class="article-card ${isTr ? "is-ai" : ""}" data-id="${escapeHtml(art.id)}">
          <div class="card-top">
            <div class="badges">
              ${freshBadge}
              <span class="badge ${evidenceBadgeClass(art.evidence_level)}">🧬 ${escapeHtml(art.evidence_level)}</span>
              <span class="badge badge-category">🏷️ ${escapeHtml(art.category)}</span>
              <span class="badge badge-source">${escapeHtml(art.source)}</span>
              <span class="badge badge-score">Kanıt ${Number(art.evidence_score || 0).toFixed(1)}</span>
            </div>
            <button
              class="bookmark-btn ${art.is_bookmarked ? "active" : ""}"
              data-action="bookmark"
              aria-label="${art.is_bookmarked ? "Favorilerden çıkar" : "Favorilere ekle"}"
            >${art.is_bookmarked ? "★" : "☆"}</button>
          </div>

          <h3 class="article-title">${escapeHtml(displayTitle)}</h3>

          <div class="article-meta">
            <span>📰 <strong>${escapeHtml(art.journal)}</strong></span>
            <span>• 📅 ${escapeHtml(formatDateTr(art.published_date))}</span>
            ${authorsText ? `<span>• ✍️ ${escapeHtml(authorsText)}</span>` : ""}
          </div>

          ${
            isTr
              ? `
                <div class="ai-summary-box">
                  <h4>📌 Kanıta Dayalı Ana Bulgular</h4>
                  <p>${escapeHtml(art.key_finding)}</p>
                </div>
                <div class="clinical-callout">
                  <h4>🩺 Klinik Pratik Notu</h4>
                  <p>${escapeHtml(art.clinical_takeaway)}</p>
                </div>
              `
              : `
                <div class="untranslated-box">
                  Bu çalışma henüz Türkçeye çevrilmedi. <strong>✨ Türkçe Özetle</strong> ile anında özetleyebilirsiniz.
                </div>
              `
          }

          ${
            isOrigOpen
              ? `
                <div class="original-box">
                  <div class="original-label">Orijinal Yayın Kaydı (İngilizce)</div>
                  <p class="original-title">${escapeHtml(art.title)}</p>
                  ${art.abstract ? `<p class="original-abstract">${escapeHtml(art.abstract)}</p>` : ""}
                </div>
              `
              : ""
          }

          ${
            art.user_note && !isNoteOpen
              ? `<div class="saved-note-preview">📝 <strong>Klinik Notunuz:</strong> ${escapeHtml(art.user_note)}</div>`
              : ""
          }

          ${
            isNoteOpen
              ? `
                <div class="note-area">
                  <textarea class="note-textarea" placeholder="Danışan görüşmeleri için kişisel klinik notunuzu yazın...">${escapeHtml(
                    art.user_note
                  )}</textarea>
                  <div class="note-actions">
                    <button class="btn btn-ghost btn-sm" data-action="close-note">Kapat</button>
                    <button class="btn btn-primary btn-sm" data-action="save-note">Notu Kaydet</button>
                  </div>
                </div>
              `
              : ""
          }

          <div class="card-footer">
            <div class="card-footer-left">
              ${
                !state.staticMode
                  ? `<button class="btn btn-ai btn-sm" data-action="summarize">
                      ✨ ${isTr ? "Özeti Yenile" : "Türkçe Özetle"}
                    </button>`
                  : ""
              }
              <button class="btn btn-ghost btn-sm" data-action="share-card">
                📤 Paylaş
              </button>
              <button class="btn btn-ghost btn-sm" data-action="open-note">
                📝 ${art.user_note ? "Notu Düzenle" : "Not Ekle"}
              </button>
              <button class="btn btn-ghost btn-sm" data-action="toggle-original">
                ${isOrigOpen ? "Orijinali Gizle ▲" : "Orijinal Metin ▼"}
              </button>
            </div>
            <div class="card-footer-right">
              ${
                art.url
                  ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(
                      art.url
                    )}" target="_blank" rel="noopener">Yayına Git ↗</a>`
                  : ""
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  const remaining = list.length - visible.length;
  if (remaining > 0) {
    els.loadMoreWrap.classList.remove("hidden");
    els.loadMoreBtn.textContent = `Daha Fazla Çalışma Göster (${remaining} çalışma daha)`;
  } else {
    els.loadMoreWrap.classList.add("hidden");
  }
}

function resetAllFilters() {
  state.category = "Tümü";
  state.dateRange = "all";
  state.evidenceLevel = "Tümü";
  state.source = "Tümü";
  state.query = "";
  state.bookmarkedOnly = false;
  els.searchInput.value = "";
  els.dateRangeFilter.value = "all";
  els.evidenceFilter.value = "Tümü";
  els.sourceFilter.value = "Tümü";
  els.categoryPills.querySelectorAll(".pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.category === "Tümü");
  });
  fetchArticles();
}

async function refreshStaticData() {
  showToast("En güncel çalışmalar kontrol ediliyor...");
  try {
    const res = await fetch(`./data/articles.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Veri alınamadı");
    const payload = await res.json();
    state.staticMeta = payload.meta || {};
    state.staticAllArticles = payload.articles || [];
    applyStaticLocalState();
    await fetchStats();
    await fetchArticles();
    showToast(`Güncel! ${state.staticAllArticles.length} Türkçe çalışma yüklendi.`);
  } catch {
    showToast("Güncelleme kontrol edilemedi. İnternet bağlantınızı kontrol edin.", true);
  }
}

async function triggerLiveScan() {
  if (state.staticMode) {
    await refreshStaticData();
    return;
  }
  const daysBack = Number(els.daysBackSelect.value || 7);
  const icon = els.scanBtn.querySelector(".btn-icon");
  const label = els.scanBtn.querySelector(".btn-label");

  els.scanBtn.disabled = true;
  icon.classList.add("spinning");
  label.textContent = "Taranıyor...";
  showToast("Bilimsel kaynaklar taranıyor ve Türkçe klinik özetler hazırlanıyor...");

  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days_back: daysBack, max_ai_articles: 12, run_ai: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Tarama başarısız oldu.");

    await fetchStats();
    await fetchArticles();
    const aiMsg =
      data.ai_summarized > 0 ? ` • ${data.ai_summarized} çalışma Türkçeleştirildi` : "";
    showToast(`Tarama tamamlandı: ${data.total_fetched} çalışma bulundu (${data.new_added} yeni)${aiMsg}`);
  } catch (err) {
    showToast(err.message || "Tarama sırasında hata oluştu.", true);
  } finally {
    els.scanBtn.disabled = false;
    icon.classList.remove("spinning");
    label.textContent = "Canlı Tara";
  }
}

async function triggerBatchTranslate() {
  const origText = els.translateMoreBtn.textContent;
  els.translateMoreBtn.disabled = true;
  els.translateMoreBtn.textContent = "⏳ Türkçeleştiriliyor...";
  showToast("Yüksek kanıtlı çalışmalar Türkçe klinik özetlere dönüştürülüyor...");

  try {
    const res = await fetch("/api/translate-batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 15 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Türkçeleştirme başarısız oldu.");

    await fetchStats();
    await fetchArticles();
    showToast(`${data.translated} yeni çalışma Türkçeleştirildi!`);
  } catch (err) {
    showToast(err.message || "Türkçeleştirme sırasında hata oluştu.", true);
    els.translateMoreBtn.textContent = origText;
  } finally {
    els.translateMoreBtn.disabled = false;
  }
}

async function handleArticleAction(event) {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const card = btn.closest(".article-card");
  if (!card) return;
  const articleId = card.dataset.id;
  const action = btn.dataset.action;
  const art = state.articles.find((a) => a.id === articleId);
  if (!art) return;

  if (action === "toggle-original") {
    if (state.expandedOriginals.has(articleId)) state.expandedOriginals.delete(articleId);
    else state.expandedOriginals.add(articleId);
    renderArticles();
    return;
  }

  if (action === "bookmark") {
    const nextVal = !art.is_bookmarked;
    if (state.staticMode) {
      const bms = loadLocalMap(LOCAL_BOOKMARKS_KEY);
      if (nextVal) bms[articleId] = true;
      else delete bms[articleId];
      saveLocalMap(LOCAL_BOOKMARKS_KEY, bms);
      art.is_bookmarked = nextVal;
      await fetchStats();
      if (state.bookmarkedOnly && !nextVal) await fetchArticles(false);
      else renderArticles();
      showToast(nextVal ? "Favorilerinize kaydedildi." : "Favorilerden çıkarıldı.");
      return;
    }

    const res = await fetch(`/api/articles/${encodeURIComponent(articleId)}/bookmark`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookmarked: nextVal }),
    });
    if (res.ok) {
      art.is_bookmarked = nextVal;
      await fetchStats();
      if (state.bookmarkedOnly && !nextVal) await fetchArticles(false);
      else renderArticles();
      showToast(nextVal ? "Favorilerinize kaydedildi." : "Favorilerden çıkarıldı.");
    }
    return;
  }

  if (action === "open-note") {
    state.openNotes.add(articleId);
    renderArticles();
    return;
  }

  if (action === "close-note") {
    state.openNotes.delete(articleId);
    renderArticles();
    return;
  }

  if (action === "save-note") {
    const textarea = card.querySelector(".note-textarea");
    const noteText = (textarea ? textarea.value : "").trim();
    if (state.staticMode) {
      const notes = loadLocalMap(LOCAL_NOTES_KEY);
      if (noteText) notes[articleId] = noteText;
      else delete notes[articleId];
      saveLocalMap(LOCAL_NOTES_KEY, notes);
      art.user_note = noteText;
      state.openNotes.delete(articleId);
      renderArticles();
      showToast("Klinik notunuz kaydedildi.");
      return;
    }

    const res = await fetch(`/api/articles/${encodeURIComponent(articleId)}/note`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: noteText }),
    });
    if (res.ok) {
      art.user_note = noteText;
      state.openNotes.delete(articleId);
      renderArticles();
      showToast("Klinik notunuz kaydedildi.");
    }
    return;
  }

  if (action === "share-card") {
    await shareOrCopy(art.title_tr || art.title, buildSingleShareText(art));
    return;
  }

  if (action === "summarize") {
    if (!state.geminiConfigured) {
      showToast("Önce Ayarlar bölümünden ücretsiz Google Gemini anahtarınızı ekleyin.", true);
      openSettingsModal();
      return;
    }
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "⏳ Türkçeleştiriliyor...";
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(articleId)}/summarize`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Özetleme başarısız.");
      const idx = state.articles.findIndex((a) => a.id === articleId);
      if (idx !== -1 && data.article) state.articles[idx] = data.article;
      await fetchStats();
      renderArticles();
      showToast("Türkçe klinik özet oluşturuldu!");
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

async function openDigestModal() {
  els.digestModal.classList.remove("hidden");
  await loadDigestPreview();
}

async function loadDigestPreview() {
  els.digestPreviewText.textContent = "Günlük Türkçe bülten hazırlanıyor...";
  const limit = Number(els.digestLimit.value || 5);
  if (state.staticMode) {
    els.digestPreviewText.textContent = buildDigestText(limit);
    return;
  }
  const res = await fetch(`/api/digest-preview?limit=${limit}`);
  const data = await res.json();
  els.digestPreviewText.textContent = (data.messages || []).join("\n\n──────────\n\n");
}

async function openSettingsModal() {
  els.settingsModal.classList.remove("hidden");
  const res = await fetch("/api/settings");
  const data = await res.json();
  els.inputRecipient.value = data.recipient_name || "Dyt. Aydan Bilgin";
  els.inputGeminiKey.value = "";
  els.inputGeminiModel.value = data.gemini_model || "gemini-3.5-flash";
  els.inputElsevierKey.value = "";
  els.inputNcbiEmail.value = data.ncbi_email || "";

  els.geminiKeyHint.textContent = data.gemini_configured
    ? `✅ Kayıtlı Gemini anahtarı aktif (${data.gemini_key_masked})`
    : "⚠️ Henüz Gemini anahtarı tanımlanmadı.";
  els.elsevierHint.textContent = data.elsevier_configured
    ? "✅ Kayıtlı ScienceDirect / Elsevier anahtarı mevcut."
    : "Anahtar olmadan da ScienceDirect'in önde gelen beslenme dergileri otomatik taranır.";
}

async function handleInstallClick() {
  if (state.deferredInstallPrompt) {
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    if (outcome === "accepted") {
      showToast("Uygulama ana ekranınıza eklendi!");
    }
    return;
  }
  els.installModal.classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
}

// Olay Dinleyicileri
els.scanBtn.addEventListener("click", triggerLiveScan);
els.staticRefreshBtn.addEventListener("click", refreshStaticData);
els.mobileRefreshPill.addEventListener("click", triggerLiveScan);
els.translateMoreBtn.addEventListener("click", triggerBatchTranslate);
els.installAppBtn.addEventListener("click", handleInstallClick);
els.digestBtn.addEventListener("click", openDigestModal);
els.settingsBtn.addEventListener("click", openSettingsModal);
els.bannerSettingsBtn.addEventListener("click", openSettingsModal);
els.clearFiltersBtn.addEventListener("click", resetAllFilters);
els.articlesContainer.addEventListener("click", handleArticleAction);

els.loadMoreBtn.addEventListener("click", () => {
  state.visibleCount += PAGE_SIZE;
  renderArticles();
});

els.scrollTopBtn.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

window.addEventListener("scroll", () => {
  els.scrollTopBtn.classList.toggle("hidden", window.scrollY < 500);
});

// Mobil Alt Menü
els.tabHome.addEventListener("click", () => {
  state.bookmarkedOnly = false;
  fetchArticles();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

els.tabFavorites.addEventListener("click", () => {
  state.bookmarkedOnly = true;
  fetchArticles();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

els.tabDigest.addEventListener("click", openDigestModal);
els.tabRefresh.addEventListener("click", triggerLiveScan);
els.tabInstall.addEventListener("click", handleInstallClick);

els.digestLimit.addEventListener("change", loadDigestPreview);
els.shareDigestBtn.addEventListener("click", () => {
  shareOrCopy("Günlük Kanıta Dayalı Beslenme Bülteni", els.digestPreviewText.textContent);
});

document.querySelectorAll("[data-close]").forEach((el) => {
  el.addEventListener("click", () => closeModal(el.dataset.close));
});

let searchDebounce = null;
els.searchInput.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    state.query = els.searchInput.value;
    fetchArticles();
  }, 220);
});

els.dateRangeFilter.addEventListener("change", () => {
  state.dateRange = els.dateRangeFilter.value;
  fetchArticles();
});

els.evidenceFilter.addEventListener("change", () => {
  state.evidenceLevel = els.evidenceFilter.value;
  fetchArticles();
});

els.sourceFilter.addEventListener("change", () => {
  state.source = els.sourceFilter.value;
  fetchArticles();
});

els.sortFilter.addEventListener("change", () => {
  state.sortBy = els.sortFilter.value;
  fetchArticles();
});

els.categoryPills.addEventListener("click", (e) => {
  const pill = e.target.closest(".pill");
  if (!pill) return;
  els.categoryPills.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
  pill.classList.add("active");
  state.category = pill.dataset.category;
  fetchArticles();
});

els.bookmarkToggle.addEventListener("click", () => {
  state.bookmarkedOnly = !state.bookmarkedOnly;
  fetchArticles();
});

els.showUntranslatedToggle.addEventListener("click", () => {
  state.showUntranslated = !state.showUntranslated;
  els.showUntranslatedToggle.classList.toggle("active", state.showUntranslated);
  fetchArticles();
});

els.settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    recipient_name: els.inputRecipient.value,
    gemini_model: els.inputGeminiModel.value,
    ncbi_email: els.inputNcbiEmail.value,
  };
  if (els.inputGeminiKey.value.trim()) {
    payload.gemini_api_key = els.inputGeminiKey.value.trim();
  }
  if (els.inputElsevierKey.value.trim()) {
    payload.elsevier_api_key = els.inputElsevierKey.value.trim();
  }

  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    closeModal("settingsModal");
    await fetchStats();
    await fetchArticles();
    showToast("Ayarlar kaydedildi!");
  } else {
    showToast("Ayarlar kaydedilemedi.", true);
  }
});

// İlk Yükleme (Canlı Sunucu veya 7/24 GitHub Pages PWA Otomatik Algılama)
(async function init() {
  try {
    const probe = await fetch("/api/stats");
    if (!probe.ok) throw new Error("Static mode");
    const statsData = await probe.json();
    state.staticMode = false;
    updateStatsUI(statsData, null);
    await fetchArticles();
    focusDeepLinkedArticle();
  } catch {
    state.staticMode = true;
    try {
      const res = await fetch(`./data/articles.json?v=${Date.now()}`, { cache: "no-store" });
      const payload = await res.json();
      state.staticMeta = payload.meta || {};
      state.staticAllArticles = payload.articles || [];
      applyStaticLocalState();
      await fetchStats();
      await fetchArticles();
      focusDeepLinkedArticle();
    } catch {
      showToast("Makale verisi yüklenemedi. Lütfen internet bağlantınızı kontrol edin.", true);
    }
  }
})();
