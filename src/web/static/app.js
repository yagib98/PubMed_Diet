/* ==========================================================================
   Dyt. Aydan Bilgin — Klinik Beslenme Literatür Asistanı (iOS Native Minimal)
   Özellikler: Poliklinik Öncelikli PICO Akışı, Sesli Özet Oynatıcı (Podcast),
   Kaynakçalı Klinik Soru-Cevap (Arşiv + Canlı PubMed/Europe PMC), PubMed/DOI
   Link Özetleyici, SM-2 Aralıklı Tekrar Bilgi Kartları, Sesli Not Asistanı,
   4 Slaytlık Sunum / Word (.doc) Dışa Aktarım, APA 7 & Vancouver Kaynakça.
   ========================================================================== */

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
  deviceGeminiKey: "aydan_device_gemini_key_v1",
  deviceGeminiModel: "aydan_device_gemini_model_v1",
  customArticles: "aydan_custom_articles_v1",
  flashcardState: "aydan_flashcards_sm2_v1",
  weeklyHabits: "aydan_weekly_habits_v1",
  voiceNotes: "aydan_voice_notes_v1",
};

const DEFAULT_FOLDERS = ["Favorilerim", "PKOS Danışanları", "Sunum Kaynakları"];
const PAGE_SIZE = 20;
const AUDIO_RATES = [0.9, 1.0, 1.25, 1.5];

const state = {
  staticMode: false,
  activeView: "explore", // explore | ask | study | folders
  allArticles: [],
  filteredArticles: [],
  meta: {},
  segment: "value", // value (Danışan Öncelikli) | newest | week
  category: "Tümü",
  dateRange: "all",
  evidenceLevel: "Tümü",
  source: "Tümü",
  subTag: "",
  query: "",
  activeFolder: "Tümü",
  visibleCount: PAGE_SIZE,
  openNotes: new Set(),
  folders: [],
  articleFolders: {},
  notes: {},
  voiceNotes: [],
  flashcardProgress: {},
  flashcardQueue: [],
  flashcardIndex: 0,
  flashcardRevealed: false,
  weeklyHabits: { weekKey: "", reads: [], audios: 0, cards: 0 },
  audioQueue: [],
  audioIndex: 0,
  audioRateIdx: 1,
  audioPaused: false,
  activeSlideArticle: null,
  assignArticleId: null,
  deferredInstallPrompt: null,
  recognition: null,
  isRecording: false,
};

const els = {
  recipientTitle: document.getElementById("recipientTitle"),
  headerMeta: document.getElementById("headerMeta"),
  feedSubbar: document.getElementById("feedSubbar"),
  viewFeed: document.getElementById("viewFeed"),
  viewAsk: document.getElementById("viewAsk"),
  viewStudy: document.getElementById("viewStudy"),
  briefingBanner: document.getElementById("briefingBanner"),
  briefingHeadline: document.getElementById("briefingHeadline"),
  briefingSub: document.getElementById("briefingSub"),
  playBriefingBtn: document.getElementById("playBriefingBtn"),
  weeklyHabitText: document.getElementById("weeklyHabitText"),
  refreshCloudBtn: document.getElementById("refreshCloudBtn"),
  liveScanBtn: document.getElementById("liveScanBtn"),
  settingsBtn: document.getElementById("settingsBtn"),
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
  exportFolderReviewBtn: document.getElementById("exportFolderReviewBtn"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  resultsCount: document.getElementById("resultsCount"),
  activeFilterChips: document.getElementById("activeFilterChips"),
  articlesContainer: document.getElementById("articlesContainer"),
  loadMoreWrap: document.getElementById("loadMoreWrap"),
  loadMoreBtn: document.getElementById("loadMoreBtn"),
  scrollTopBtn: document.getElementById("scrollTopBtn"),
  mobileFavBadge: document.getElementById("mobileFavBadge"),
  askForm: document.getElementById("askForm"),
  askInput: document.getElementById("askInput"),
  askSubmitBtn: document.getElementById("askSubmitBtn"),
  askModeHint: document.getElementById("askModeHint"),
  askSuggestions: document.getElementById("askSuggestions"),
  askResultBox: document.getElementById("askResultBox"),
  linkSummarizeForm: document.getElementById("linkSummarizeForm"),
  linkInput: document.getElementById("linkInput"),
  linkSubmitBtn: document.getElementById("linkSubmitBtn"),
  linkResultBox: document.getElementById("linkResultBox"),
  habitReads: document.getElementById("habitReads"),
  habitAudios: document.getElementById("habitAudios"),
  habitCards: document.getElementById("habitCards"),
  fcCounter: document.getElementById("fcCounter"),
  flashcardStage: document.getElementById("flashcardStage"),
  voiceRecordBtn: document.getElementById("voiceRecordBtn"),
  voiceRecordLabel: document.getElementById("voiceRecordLabel"),
  voiceStatus: document.getElementById("voiceStatus"),
  voiceTranscript: document.getElementById("voiceTranscript"),
  structureVoiceBtn: document.getElementById("structureVoiceBtn"),
  saveVoiceNoteBtn: document.getElementById("saveVoiceNoteBtn"),
  savedVoiceNotesList: document.getElementById("savedVoiceNotesList"),
  audioBar: document.getElementById("audioBar"),
  audioTrackPos: document.getElementById("audioTrackPos"),
  audioTrackTitle: document.getElementById("audioTrackTitle"),
  audioPrevBtn: document.getElementById("audioPrevBtn"),
  audioPlayPauseBtn: document.getElementById("audioPlayPauseBtn"),
  audioIconPause: document.getElementById("audioIconPause"),
  audioIconPlay: document.getElementById("audioIconPlay"),
  audioNextBtn: document.getElementById("audioNextBtn"),
  audioRateBtn: document.getElementById("audioRateBtn"),
  audioCloseBtn: document.getElementById("audioCloseBtn"),
  filterSheet: document.getElementById("filterSheet"),
  dateRangeFilter: document.getElementById("dateRangeFilter"),
  evidenceFilter: document.getElementById("evidenceFilter"),
  sourceFilter: document.getElementById("sourceFilter"),
  subTagPicker: document.getElementById("subTagPicker"),
  resetFiltersSheetBtn: document.getElementById("resetFiltersSheetBtn"),
  slidesModal: document.getElementById("slidesModal"),
  slidesContainer: document.getElementById("slidesContainer"),
  downloadSlideDocBtn: document.getElementById("downloadSlideDocBtn"),
  printSlidesBtn: document.getElementById("printSlidesBtn"),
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
  openInstallFromSettings: document.getElementById("openInstallFromSettings"),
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
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3500);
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
  if (dateStr > todayIso) return `${TURKISH_MONTHS_SHORT[monthIdx]} ${year} (Erken)`;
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
    const hhmm = dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (dt.toDateString() === now.toDateString()) return `Bugün ${hhmm}`;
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

function getCurrentWeekKey() {
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d - onejan) / 86400000 + onejan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

function recordHabit(type, id = null) {
  const wk = getCurrentWeekKey();
  if (state.weeklyHabits.weekKey !== wk) {
    state.weeklyHabits = { weekKey: wk, reads: [], audios: 0, cards: 0 };
  }
  if (type === "read" && id && !state.weeklyHabits.reads.includes(id)) {
    state.weeklyHabits.reads.push(id);
  } else if (type === "audio") {
    state.weeklyHabits.audios += 1;
  } else if (type === "card") {
    state.weeklyHabits.cards += 1;
  }
  saveJson(STORAGE_KEYS.weeklyHabits, state.weeklyHabits);
  renderWeeklyHabits();
}

function renderWeeklyHabits() {
  const r = (state.weeklyHabits.reads || []).length;
  const a = state.weeklyHabits.audios || 0;
  const c = state.weeklyHabits.cards || 0;
  if (els.weeklyHabitText) {
    els.weeklyHabitText.textContent = `Bu hafta: ${r} inceleme · ${a} sesli özet · ${c} bilgi kartı`;
  }
  if (els.habitReads) els.habitReads.textContent = `${r} / 5`;
  if (els.habitAudios) els.habitAudios.textContent = `${a} / 3`;
  if (els.habitCards) els.habitCards.textContent = `${c} / 10`;
}

// ==================== TEMA, PWA & GÖRÜNÜM GEÇİŞİ ====================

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
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
});

function updateOnlineStatus() {
  els.offlineBanner?.classList.toggle("hidden", navigator.onLine !== false);
}
window.addEventListener("online", () => { updateOnlineStatus(); showToast("İnternet bağlantısı geri geldi."); });
window.addEventListener("offline", () => { updateOnlineStatus(); showToast("Çevrimdışı mod aktif."); });
updateOnlineStatus();

function switchView(view) {
  state.activeView = view;
  const isFeedLike = view === "explore" || view === "folders";
  els.viewFeed.classList.toggle("hidden", !isFeedLike);
  els.feedSubbar.classList.toggle("hidden", !isFeedLike);
  els.filterSheetBtn.classList.toggle("hidden", !isFeedLike);
  els.viewAsk.classList.toggle("hidden", view !== "ask");
  els.viewStudy.classList.toggle("hidden", view !== "study");
  els.briefingBanner.classList.toggle("hidden", view !== "explore");
  els.folderBar.classList.toggle("hidden", view !== "folders");

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });

  if (isFeedLike) applyFiltersAndRender();
  if (view === "study") {
    buildFlashcardQueue();
    renderFlashcard();
    renderVoiceNotes();
    renderWeeklyHabits();
  }
  if (view === "ask") updateAskModeHint();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ==================== KLASÖR, NOT & CİHAZ GEMİNİ ANAHTARI ====================

function initUserLocalData() {
  const savedFolders = loadJson(STORAGE_KEYS.folders, null);
  state.folders = Array.isArray(savedFolders) && savedFolders.length
    ? savedFolders
    : [...DEFAULT_FOLDERS];
  state.articleFolders = loadJson(STORAGE_KEYS.articleFolders, {});
  state.notes = loadJson(STORAGE_KEYS.notes, {});
  state.voiceNotes = loadJson(STORAGE_KEYS.voiceNotes, []);
  state.flashcardProgress = loadJson(STORAGE_KEYS.flashcardState, {});

  const wk = getCurrentWeekKey();
  const savedHabits = loadJson(STORAGE_KEYS.weeklyHabits, null);
  state.weeklyHabits = savedHabits && savedHabits.weekKey === wk
    ? savedHabits
    : { weekKey: wk, reads: [], audios: 0, cards: 0 };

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

function getDeviceGeminiKey() {
  return String(localStorage.getItem(STORAGE_KEYS.deviceGeminiKey) || "").trim();
}

function getDeviceGeminiModel() {
  return String(localStorage.getItem(STORAGE_KEYS.deviceGeminiModel) || "gemini-3.5-flash-lite").trim();
}

function updateAskModeHint() {
  if (!state.staticMode) {
    els.askModeHint.textContent = "Lokal sunucu + canlı PubMed / Europe PMC aktif";
  } else if (getDeviceGeminiKey()) {
    els.askModeHint.textContent = "Canlı PubMed + Gemini kaynakçalı sentez aktif";
  } else {
    els.askModeHint.textContent = "Arşiv + canlı PubMed aktif (AI sentez için Ayarlar'dan ücretsiz Gemini anahtarı ekleyin)";
  }
}

async function callDeviceGeminiJson(prompt) {
  const key = getDeviceGeminiKey();
  if (!key) throw new Error("NO_DEVICE_KEY");
  const models = [getDeviceGeminiModel(), "gemini-3.5-flash-lite", "gemini-3.5-flash"];
  const uniqueModels = [...new Set(models.filter(Boolean))];
  let lastErr = null;
  for (const model of uniqueModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.15, responseMimeType: "application/json" },
            safetySettings: [
              { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
              { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
              { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_ONLY_HIGH" },
              { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_ONLY_HIGH" },
            ],
          }),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (text.trim()) {
        const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
        return JSON.parse(cleaned);
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Gemini yanıt veremedi.");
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
    (list || []).forEach((f) => { counts[f] = (counts[f] || 0) + 1; });
  });
  els.folderChips.innerHTML = ["Tümü", ...state.folders]
    .map(
      (name) => `
      <button class="cat-chip ${state.activeFolder === name ? "active" : ""}" data-folder="${escapeHtml(name)}">
        ${escapeHtml(name)} (${counts[name] || 0})
      </button>`
    )
    .join("");
}

// ==================== SESLİ ÖZET OYNATICI (PODCAST MODU) ====================

function buildSpokenScript(art) {
  const parts = [`${art.title_tr || art.title}.`, `${art.evidence_level}, ${art.journal}.`];
  if (art.population) parts.push(`Popülasyon: ${art.population}.`);
  if (art.intervention) parts.push(`Müdahale: ${art.intervention}.`);
  if (art.key_finding) parts.push(`Temel bulgu: ${art.key_finding}`);
  if (art.clinical_takeaway) parts.push(`Klinik pratik notu: ${art.clinical_takeaway}`);
  return parts.join(" ");
}

function stopAudioPlayback() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  state.audioQueue = [];
  state.audioPaused = false;
  els.audioBar.classList.add("hidden");
}

function playAudioQueue(articles, startIndex = 0) {
  if (!("speechSynthesis" in window)) {
    showToast("Bu tarayıcı sesli okuma özelliğini desteklemiyor.", true);
    return;
  }
  if (!articles.length) {
    showToast("Dinlenecek çalışma bulunamadı.", true);
    return;
  }
  state.audioQueue = articles;
  state.audioIndex = startIndex;
  state.audioPaused = false;
  els.audioBar.classList.remove("hidden");
  speakCurrentTrack();
}

function speakCurrentTrack() {
  window.speechSynthesis.cancel();
  const art = state.audioQueue[state.audioIndex];
  if (!art) {
    stopAudioPlayback();
    return;
  }
  els.audioTrackPos.textContent = `Sesli Özet · ${state.audioIndex + 1} / ${state.audioQueue.length}`;
  els.audioTrackTitle.textContent = art.title_tr || art.title;
  els.audioIconPause.classList.remove("hidden");
  els.audioIconPlay.classList.add("hidden");
  state.audioPaused = false;

  const utter = new SpeechSynthesisUtterance(buildSpokenScript(art));
  utter.lang = "tr-TR";
  utter.rate = AUDIO_RATES[state.audioRateIdx] || 1.0;

  const voices = window.speechSynthesis.getVoices();
  const trVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("tr"));
  if (trVoice) utter.voice = trVoice;

  utter.onend = () => {
    recordHabit("audio");
    if (state.audioIndex + 1 < state.audioQueue.length) {
      state.audioIndex += 1;
      speakCurrentTrack();
    } else {
      showToast("Sesli özet tamamlandı.");
      stopAudioPlayback();
    }
  };
  utter.onerror = () => {};
  window.speechSynthesis.speak(utter);
}

// ==================== SUNUM (4 SLAYT) & WORD (.DOC) DERLEME YAZICI ====================

function openSlidesModal(art) {
  state.activeSlideArticle = art;
  recordHabit("read", art.id);
  const slides = [
    {
      num: "Slayt 1 / 4 · Başlık ve Kaynak",
      title: art.title_tr || art.title,
      body: `${art.evidence_level} · ${art.category}<br/>${art.journal} (${(art.published_date || "").slice(0, 4)}) · ${art.source}`,
    },
    {
      num: "Slayt 2 / 4 · Popülasyon ve Müdahale (PICO)",
      title: "Çalışma Tasarımı",
      body: `<strong>Popülasyon:</strong> ${escapeHtml(art.population || "Orijinal makalede tanımlanan yetişkin klinik grup")}<br/><br/><strong>Müdahale ve Süre:</strong> ${escapeHtml(art.intervention || "Beslenme / diyetetik müdahale protokolü")}`,
    },
    {
      num: "Slayt 3 / 4 · Temel Kanıtlar",
      title: "Ana Bulgular",
      body: `${escapeHtml(art.key_finding)}${art.limitations ? `<br/><br/><strong>Kısıtlılık / Not:</strong> ${escapeHtml(art.limitations)}` : ""}`,
    },
    {
      num: "Slayt 4 / 4 · Klinik Pratik ve Kaynakça",
      title: "Danışan Görüşmesinde Uygulama",
      body: `${escapeHtml(art.clinical_takeaway)}<br/><br/><small><strong>APA 7:</strong> ${escapeHtml(formatApaCitation(art))}</small>`,
    },
  ];
  els.slidesContainer.innerHTML = slides
    .map(
      (s) => `
      <div class="slide-card">
        <div class="slide-num">${s.num}</div>
        <h3>${escapeHtml(s.title)}</h3>
        <p>${s.body}</p>
      </div>`
    )
    .join("");
  els.slidesModal.classList.remove("hidden");
}

function downloadWordHtml(filename, title, htmlBody) {
  const docHtml = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
  <style>body{font-family:Calibri,Arial,sans-serif;line-height:1.55;color:#111827;max-width:720px;margin:24px auto;}h1{color:#0f5e4d;font-size:20pt;}h2{color:#0f5e4d;font-size:13pt;margin-top:18pt;}p{font-size:11pt;}hr{border:none;border-top:1px solid #d1d5db;margin:16pt 0;}</style>
  </head><body>${htmlBody}<hr/><p style="font-size:9pt;color:#6b7280;">Hazırlayan: ${escapeHtml(state.meta.recipient_name || "Dyt. Aydan Bilgin")} Literatür Asistanı · Bilgilendirme ve eğitim amaçlıdır.</p></body></html>`;
  const blob = new Blob(["\ufeff", docHtml], { type: "application/msword;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function exportActiveFolderReviewDoc() {
  const list = state.filteredArticles;
  if (!list.length) {
    showToast("Bu klasörde derleme oluşturulacak çalışma yok.", true);
    return;
  }
  const folderTitle = state.activeFolder === "Tümü" ? "Klinik Beslenme Seçkisi" : state.activeFolder;
  const sections = list
    .map(
      (art, idx) => `
      <h2>${idx + 1}. ${escapeHtml(art.title_tr || art.title)} [${idx + 1}]</h2>
      <p><strong>Kanıt Düzeyi:</strong> ${escapeHtml(art.evidence_level)} · ${escapeHtml(art.journal)} (${escapeHtml((art.published_date || "").slice(0, 4))})</p>
      ${art.population ? `<p><strong>Popülasyon:</strong> ${escapeHtml(art.population)}</p>` : ""}
      ${art.intervention ? `<p><strong>Müdahale:</strong> ${escapeHtml(art.intervention)}</p>` : ""}
      <p><strong>Temel Bulgu:</strong> ${escapeHtml(art.key_finding)} [${idx + 1}]</p>
      <p><strong>Klinik Pratik Notu:</strong> ${escapeHtml(art.clinical_takeaway)}</p>`
    )
    .join("");
  const refs = list
    .map((art, idx) => `<p>[${idx + 1}] ${escapeHtml(formatApaCitation(art))}</p>`)
    .join("");
  const fullHtml = `<h1>${escapeHtml(folderTitle)} — Kanıta Dayalı Derleme Taslağı</h1>${sections}<hr/><h2>Kaynakça (APA 7)</h2>${refs}`;
  downloadWordHtml(`${folderTitle.replace(/\s+/g, "_")}_Derleme.doc`, folderTitle, fullHtml);
  showToast("Kaynakçalı Word (.doc) derleme taslağı indirildi.");
}

// ==================== KAYNAKÇALI KLİNİK SORU-CEVAP & LİNK ÖZETLEYİCİ ====================

async function searchEuropePmcLive(queryStr, pageSize = 5) {
  const url =
    "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" +
    new URLSearchParams({
      query: `(${queryStr}) AND (SRC:MED) AND (PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Practice Guideline")`,
      format: "json",
      resultType: "core",
      pageSize: String(pageSize),
      sort: "P_PDATE_D desc",
    }).toString();
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.resultList?.result || []).map((item) => {
    const pmid = String(item.pmid || "").trim();
    const doi = String(item.doi || "").trim();
    return {
      title: String(item.title || "").replace(/<[^>]+>/g, "").trim(),
      journal: item.journalTitle || "Europe PMC",
      year: String(item.pubYear || ""),
      evidence_level: "Hakemli Klinik Çalışma",
      url: pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : doi ? `https://doi.org/${doi}` : "",
      summary: String(item.abstractText || "").replace(/<[^>]+>/g, " ").slice(0, 650),
    };
  });
}

async function handleClinicalAsk(question) {
  const q = question.trim();
  if (!q) return;
  els.askSubmitBtn.disabled = true;
  els.askSubmitBtn.textContent = "Aranıyor...";
  els.askResultBox.classList.remove("hidden");
  els.askResultBox.innerHTML = `<p class="field-hint">1 yıllık arşiviniz ve canlı PubMed / Europe PMC literatürü taranıyor...</p>`;

  try {
    // 1. Lokal FastAPI sunucusu varsa doğrudan backend /api/ask kullan
    if (!state.staticMode) {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      renderAskResult(data.answer, data.sources || []);
      return;
    }

    // 2. Statik Mobil PWA modu: yerel arşiv + canlı Europe PMC + opsiyonel cihaz içi Gemini sentez
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    const localScored = state.allArticles
      .map((art) => {
        const hay = [art.title_tr, art.title, art.key_finding, art.clinical_takeaway, art.population, art.intervention, (art.tags || []).join(" ")].join(" ").toLowerCase();
        const hits = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
        return { art, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || (b.art.client_relevance_score || 0) - (a.art.client_relevance_score || 0))
      .slice(0, 4);

    const sources = localScored.map(({ art }) => ({
      title: art.title_tr || art.title,
      journal: art.journal,
      year: (art.published_date || "").slice(0, 4),
      evidence_level: art.evidence_level,
      url: art.url,
      summary: `${art.population ? art.population + ". " : ""}${art.key_finding} ${art.clinical_takeaway}`,
    }));

    try {
      const liveItems = await searchEuropePmcLive(q, 4);
      const seenUrl = new Set(sources.map((s) => s.url));
      liveItems.forEach((it) => {
        if (it.url && !seenUrl.has(it.url) && sources.length < 6) {
          seenUrl.add(it.url);
          sources.push(it);
        }
      });
    } catch {
      // offline fallback
    }

    if (!sources.length) {
      renderAskResult("Bu soruyla doğrudan eşleşen hakemli bir çalışma bulunamadı. Daha genel veya İngilizce etken madde adıyla (ör. inositol, probiotics, GLP-1) deneyebilirsiniz.", []);
      return;
    }

    let answerText = "";
    if (getDeviceGeminiKey()) {
      const numbered = sources.map((s, i) => `[${i + 1}] ${s.title} (${s.journal}, ${s.year}): ${s.summary}`).join("\n");
      const prompt = `Sen kanıta dayalı klinik beslenme uzmanısın. Aşağıdaki klinik soruyu YALNIZCA verilen numaralı gerçek kaynaklara dayanarak Türkçe yanıtla.
- Her önemli bulgunun sonuna ilgili kaynak numarasını [1], [2] şeklinde yaz.
- Kaynaklarda olmayan bilgi veya referans ASLA uydurma; dozaj, süre ve p-değeri varsa belirt.
Yalnızca şu JSON nesnesini döndür: {"answer": "Net, paragraflı ve [1], [2] atıflı Türkçe yanıt."}

Soru: ${q}
Kaynaklar:
${numbered}`;
      try {
        const parsed = await callDeviceGeminiJson(prompt);
        answerText = parsed.answer || "";
      } catch {
        answerText = "Aşağıdaki gerçek bilimsel kaynaklar sorunuzla eşleşti:";
      }
    } else {
      answerText =
        "Aşağıdaki gerçek hakemli çalışmalar sorunuzla eşleşti. Yapay zekanın bu kaynakları tek bir klinik yanıtta sentezlemesi için sağ üstteki Ayarlar simgesinden ücretsiz Gemini anahtarınızı bu cihaza ekleyebilirsiniz.";
    }
    renderAskResult(answerText, sources);
  } catch (err) {
    renderAskResult("Sorgu sırasında bir hata oluştu. İnternet bağlantınızı kontrol edin.", []);
  } finally {
    els.askSubmitBtn.disabled = false;
    els.askSubmitBtn.textContent = "Yanıtla";
  }
}

function renderAskResult(answer, sources) {
  const srcHtml = sources
    .map(
      (s, i) => `
      <a class="ask-source-item" href="${escapeHtml(s.url || "#")}" target="_blank" rel="noopener">
        <div class="ask-source-title">[${i + 1}] ${escapeHtml(s.title)}</div>
        <div class="ask-source-meta">${escapeHtml(s.evidence_level || "")} · ${escapeHtml(s.journal || "")} ${s.year ? `· ${escapeHtml(s.year)}` : ""}</div>
      </a>`
    )
    .join("");

  els.askResultBox.innerHTML = `
    <div class="ask-answer">${escapeHtml(answer)}</div>
    ${srcHtml ? `<div class="ask-sources"><div class="briefing-kicker">Doğrulanmış Kaynaklar (${sources.length})</div>${srcHtml}</div>` : ""}
  `;
}

async function handleSummarizeLink(identifier) {
  const ident = identifier.trim();
  if (!ident) return;
  els.linkSubmitBtn.disabled = true;
  els.linkSubmitBtn.textContent = "Özetleniyor...";
  els.linkResultBox.classList.remove("hidden");
  els.linkResultBox.innerHTML = `<p class="field-hint">Makale PubMed / Europe PMC üzerinden çekiliyor...</p>`;

  try {
    let artObj = null;
    if (!state.staticMode) {
      const res = await fetch("/api/summarize-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: ident }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Özetlenemedi.");
      artObj = data.article;
    } else {
      const pmidM = ident.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i);
      const doiM = ident.match(/(10\.\d{4,9}\/[^\s]+)/i);
      let q = "";
      if (pmidM) q = `EXT_ID:${pmidM[1]} AND SRC:MED`;
      else if (/^\d+$/.test(ident)) q = `EXT_ID:${ident} AND SRC:MED`;
      else if (doiM) q = `DOI:"${doiM[1].replace(/\.$/, "")}"`;
      else throw new Error("Geçerli bir PubMed bağlantısı, PMID veya DOI girin.");

      const epRes = await fetch(
        "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" +
          new URLSearchParams({ query: q, format: "json", resultType: "core", pageSize: "1" })
      );
      const epData = await epRes.json();
      const item = epData?.resultList?.result?.[0];
      if (!item) throw new Error("Bu PMID veya DOI ile eşleşen makale bulunamadı.");

      const pmid = String(item.pmid || "").trim();
      const doi = String(item.doi || "").trim();
      const rawTitle = String(item.title || "").replace(/<[^>]+>/g, "").trim();
      const rawAbstract = String(item.abstractText || "").replace(/<[^>]+>/g, " ").trim();
      if (rawAbstract.length < 60) throw new Error("Bu makalenin özet (abstract) metni kaynakta henüz boş.");
      if (!getDeviceGeminiKey()) {
        throw new Error("Telefondan anlık link özetlemek için sağ üstteki Ayarlar simgesinden ücretsiz Gemini anahtarınızı ekleyin.");
      }

      const prompt = `Sen klinik beslenme editörüsün. Bu makaleyi Türkçe PICO formatında özetle. Uydurma veri ekleme; p-değeri ve n sayısını koru.
Yalnızca şu JSON nesnesini döndür:
{"title_tr":"...","category":"Klinik Beslenme | Metabolik Sağlık & Obezite | Bağırsak & Mikrobiyota | Kadın Sağlığı & Hormon | Sporcu Beslenmesi & Takviye","evidence_level":"Meta-Analiz | Sistematik Derleme | Randomize Kontrollü Çalışma | Klinik Kılavuz","population":"...","intervention":"...","key_finding":"...","clinical_takeaway":"...","limitations":"","tags":["..."],"flashcard_q":"...","flashcard_a":"..."}
Başlık: ${rawTitle}
Özet: ${rawAbstract.slice(0, 2600)}`;

      const parsed = await callDeviceGeminiJson(prompt);
      artObj = {
        id: doi ? `doi:${doi.toLowerCase()}` : `pmid:${pmid}`,
        source: pmid ? "PubMed" : "Europe PMC",
        title: rawTitle,
        title_tr: parsed.title_tr || rawTitle,
        journal: item.journalTitle || "PubMed",
        published_date: String(item.firstPublicationDate || "").slice(0, 10),
        url: pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : `https://doi.org/${doi}`,
        doi,
        pmid,
        authors: (item.authorList?.author || []).slice(0, 5).map((a) => a.fullName).filter(Boolean),
        category: parsed.category || "Klinik Beslenme",
        evidence_level: parsed.evidence_level || "Hakemli Klinik Çalışma",
        population: parsed.population || "",
        intervention: parsed.intervention || "",
        key_finding: parsed.key_finding || "",
        clinical_takeaway: parsed.clinical_takeaway || "",
        limitations: parsed.limitations || "",
        tags: parsed.tags || [],
        flashcard_q: parsed.flashcard_q || "",
        flashcard_a: parsed.flashcard_a || "",
        client_relevance_score: 10,
        importance_score: 9,
        is_ai_summarized: true,
      };
      const custom = loadJson(STORAGE_KEYS.customArticles, []);
      const filteredCustom = custom.filter((c) => c.id !== artObj.id);
      filteredCustom.unshift(artObj);
      saveJson(STORAGE_KEYS.customArticles, filteredCustom.slice(0, 40));
    }

    if (artObj) {
      state.allArticles = [artObj, ...state.allArticles.filter((a) => a.id !== artObj.id)];
      renderHeaderMeta();
      els.linkResultBox.innerHTML = `
        <div class="ask-source-item">
          <div class="ask-source-title">${escapeHtml(artObj.title_tr || artObj.title)}</div>
          <div class="ask-source-meta">${escapeHtml(artObj.evidence_level)} · ${escapeHtml(artObj.journal)}</div>
          <p class="tool-sub" style="margin-top:8px;"><strong>Bulgu:</strong> ${escapeHtml(artObj.key_finding)}</p>
          <p class="tool-sub" style="color:var(--primary);"><strong>Pratik Not:</strong> ${escapeHtml(artObj.clinical_takeaway)}</p>
        </div>`;
      els.linkInput.value = "";
      showToast("Makale PICO formatında özetlendi ve kütüphanenize eklendi.");
    }
  } catch (err) {
    els.linkResultBox.innerHTML = `<p class="field-hint" style="color:#b91c1c;">${escapeHtml(err.message || "Özetleme başarısız.")}</p>`;
  } finally {
    els.linkSubmitBtn.disabled = false;
    els.linkSubmitBtn.textContent = "Özetle";
  }
}

// ==================== ÇALIŞMA MODU: SM-2 BİLGİ KARTLARI ====================

function buildFlashcardQueue() {
  const now = Date.now();
  const candidates = state.allArticles
    .filter((a) => a.key_finding && a.clinical_takeaway)
    .map((art) => {
      const prog = state.flashcardProgress[art.id] || { due: 0, interval: 0 };
      const q =
        art.flashcard_q ||
        `${art.population ? art.population + " grubunda " : ""}${art.title_tr || art.title} çalışmasının temel klinik bulgusu nedir?`;
      const a = art.flashcard_a || `${art.key_finding} Klinik not: ${art.clinical_takeaway}`;
      return { art, q, a, due: prog.due || 0 };
    })
    .filter((item) => item.due <= now)
    .sort((x, y) => (y.art.client_relevance_score || 0) - (x.art.client_relevance_score || 0));

  state.flashcardQueue = candidates.slice(0, 20);
  state.flashcardIndex = 0;
  state.flashcardRevealed = false;
}

function renderFlashcard() {
  const queue = state.flashcardQueue;
  if (!queue.length || state.flashcardIndex >= queue.length) {
    els.fcCounter.textContent = "Tamamlandı";
    els.flashcardStage.innerHTML = `
      <div class="empty-state" style="padding:26px 16px;">
        <h3>Bugünkü bilgi kartlarınız tamamlandı</h3>
        <p>Aralıklı tekrar planına göre kartlarınız zamanı geldiğinde yeniden karşınıza çıkacak.</p>
        <button class="btn-outline btn-compact" id="resetFlashcardsBtn">Kartları Yeniden Karıştır</button>
      </div>`;
    document.getElementById("resetFlashcardsBtn")?.addEventListener("click", () => {
      state.flashcardProgress = {};
      saveJson(STORAGE_KEYS.flashcardState, {});
      buildFlashcardQueue();
      renderFlashcard();
    });
    return;
  }

  const cur = queue[state.flashcardIndex];
  els.fcCounter.textContent = `${state.flashcardIndex + 1} / ${queue.length}`;
  els.flashcardStage.innerHTML = `
    <div class="fc-card">
      <div class="card-meta-left">
        <span class="ev-pill ${evidenceClass(cur.art.evidence_level)}">${escapeHtml(shortEvidenceLabel(cur.art.evidence_level))}</span>
        <span class="cat-label">${escapeHtml(cur.art.category)} · ${escapeHtml(cur.art.journal)}</span>
      </div>
      <div class="fc-question">${escapeHtml(cur.q)}</div>
      ${
        state.flashcardRevealed
          ? `
            <div class="fc-answer">
              <strong>Kanıta Dayalı Yanıt:</strong><br/>${escapeHtml(cur.a)}
            </div>
            <div class="fc-ratings">
              <button class="fc-rate-btn" data-fc-days="0">Tekrar<small>&lt;1 dk</small></button>
              <button class="fc-rate-btn" data-fc-days="1">Zor<small>1 gün</small></button>
              <button class="fc-rate-btn" data-fc-days="3">İyi<small>3 gün</small></button>
              <button class="fc-rate-btn" data-fc-days="7">Kolay<small>7 gün</small></button>
            </div>
          `
          : `<button class="btn-primary btn-compact" id="revealFcBtn">Yanıtı Göster</button>`
      }
    </div>`;

  document.getElementById("revealFcBtn")?.addEventListener("click", () => {
    state.flashcardRevealed = true;
    renderFlashcard();
  });

  els.flashcardStage.querySelectorAll("[data-fc-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const days = Number(btn.dataset.fcDays || 0);
      if (days === 0) {
        state.flashcardQueue.push(cur);
      } else {
        state.flashcardProgress[cur.art.id] = {
          due: Date.now() + days * 86400000,
          interval: days,
        };
        saveJson(STORAGE_KEYS.flashcardState, state.flashcardProgress);
        recordHabit("card");
      }
      state.flashcardIndex += 1;
      state.flashcardRevealed = false;
      renderFlashcard();
    });
  });
}

// ==================== SESLİ NOT ASİSTANI ====================

function toggleVoiceRecording() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showToast("Bu tarayıcıda sesli dikte desteklenmiyor; Chrome veya Safari kullanabilirsiniz.", true);
    return;
  }
  if (state.isRecording && state.recognition) {
    state.recognition.stop();
    return;
  }
  const rec = new SpeechRec();
  rec.lang = "tr-TR";
  rec.continuous = true;
  rec.interimResults = true;
  let finalBuf = els.voiceTranscript.value ? els.voiceTranscript.value + "\n" : "";

  rec.onstart = () => {
    state.isRecording = true;
    els.voiceRecordBtn.classList.add("recording");
    els.voiceRecordLabel.textContent = "Kaydı Durdur";
    els.voiceStatus.textContent = "Dinleniyor (Türkçe)...";
  };
  rec.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalBuf += t + " ";
      else interim += t;
    }
    els.voiceTranscript.value = (finalBuf + interim).trim();
  };
  rec.onerror = () => {
    state.isRecording = false;
    els.voiceRecordBtn.classList.remove("recording");
    els.voiceRecordLabel.textContent = "Kayda Başla";
    els.voiceStatus.textContent = "Mikrofon izni gerekli";
  };
  rec.onend = () => {
    state.isRecording = false;
    els.voiceRecordBtn.classList.remove("recording");
    els.voiceRecordLabel.textContent = "Kayda Başla";
    els.voiceStatus.textContent = "Kayıt tamamlandı";
  };
  state.recognition = rec;
  rec.start();
}

function renderVoiceNotes() {
  if (!state.voiceNotes.length) {
    els.savedVoiceNotesList.innerHTML = "";
    return;
  }
  els.savedVoiceNotesList.innerHTML = state.voiceNotes
    .map(
      (n, idx) => `
      <div class="voice-note-item">
        <div class="voice-note-head">
          <span>${escapeHtml(n.date)}</span>
          <button class="text-action-btn" data-del-voice="${idx}">Sil</button>
        </div>
        <div style="white-space:pre-line;">${escapeHtml(n.text)}</div>
      </div>`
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
  els.citationApaText.textContent = formatApaCitation(art);
  els.citationVancouverText.textContent = formatVancouverCitation(art);
  els.citationModal.classList.remove("hidden");
}

function buildErrorReportUrl(art) {
  const repo = state.meta.repo_url || "https://github.com/yagib98/PubMed_Diet";
  const title = encodeURIComponent(`Özet Düzeltme Talebi: ${(art.title_tr || art.title).slice(0, 65)}`);
  const body = encodeURIComponent(
    `Makale ID: ${art.id}\nTürkçe Başlık: ${art.title_tr || art.title}\nKaynak: ${art.url || "-"}\nPrompt: ${art.prompt_version || "v2.1"}\n\nDüzeltme notu:\n- `
  );
  return `${repo}/issues/new?title=${title}&body=${body}`;
}

// ==================== FİLTRELEME, SIRALAMA & KART RENDER ====================

function renderSubTagPicker() {
  const counts = {};
  state.allArticles.forEach((a) => (a.tags || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 14);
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
  if (state.activeView === "folders") renderFolderChips();

  let items = [...state.allArticles];

  if (state.activeView === "folders") {
    items = items.filter((a) => {
      const assigned = getFoldersForArticle(a.id);
      return state.activeFolder === "Tümü" ? assigned.length > 0 : assigned.includes(state.activeFolder);
    });
  }
  if (state.segment === "week") {
    items = items.filter((a) => (a.published_date || "") >= getCutoffIso(7));
  }
  if (state.category !== "Tümü") {
    items = items.filter((a) => a.category === state.category);
  }
  if (state.dateRange !== "all") {
    items = items.filter((a) => (a.published_date || "") >= getCutoffIso(state.dateRange));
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
      return [a.title_tr, a.title, a.journal, a.population, a.intervention, a.key_finding, a.clinical_takeaway, a.limitations, (a.tags || []).join(" "), note]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }

  items.sort((a, b) => {
    if (state.segment === "value") {
      // Danışan Pratiği Öncelikli: Poliklinik değeri -> Klinik önem -> Güncellik
      return (
        (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7)) ||
        (Number(b.importance_score || 7) - Number(a.importance_score || 7)) ||
        String(b.published_date || "").localeCompare(String(a.published_date || ""))
      );
    }
    return (
      String(b.published_date || "").localeCompare(String(a.published_date || "")) ||
      (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7)) ||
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
  els.headerMeta.textContent = updated ? `${count} çalışma · ${updated}` : `${count} kanıta dayalı çalışma`;
}

function renderCards() {
  const list = state.filteredArticles;
  const visible = list.slice(0, state.visibleCount);

  els.resultsCount.textContent =
    state.activeView === "folders"
      ? `${state.activeFolder} · ${list.length} çalışma`
      : list.length === visible.length
        ? `${list.length} çalışma`
        : `${list.length} çalışmadan ilk ${visible.length} tanesi`;

  if (!list.length) {
    els.loadMoreWrap.classList.add("hidden");
    els.articlesContainer.innerHTML =
      state.activeView === "folders"
        ? `<div class="empty-state"><h3>Bu klasörde henüz kayıtlı çalışma yok</h3><p>Kartlardaki yer imi simgesine dokunarak klasöre ekleyebilirsiniz.</p><button class="btn-primary btn-compact" id="backToExploreBtn">Keşfet Akışına Dön</button></div>`
        : `<div class="empty-state"><h3>Seçili filtrelere uygun çalışma bulunamadı</h3><p>Arama kelimesini değiştirebilir veya filtreleri temizleyebilirsiniz.</p><button class="btn-outline btn-compact" id="resetEmptyBtn">Filtreleri Temizle</button></div>`;
    document.getElementById("backToExploreBtn")?.addEventListener("click", () => switchView("explore"));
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
      if (art.population) picoRows.push(`<div class="pico-row"><span class="pico-key">Popülasyon</span><span class="pico-val">${escapeHtml(art.population)}</span></div>`);
      if (art.intervention) picoRows.push(`<div class="pico-row"><span class="pico-key">Müdahale</span><span class="pico-val">${escapeHtml(art.intervention)}</span></div>`);
      if (art.key_finding) picoRows.push(`<div class="pico-row"><span class="pico-key">Bulgu</span><span class="pico-val">${escapeHtml(art.key_finding)}</span></div>`);
      if (art.clinical_takeaway) picoRows.push(`<div class="pico-row pico-practice"><span class="pico-key">Pratik Not</span><span class="pico-val">${escapeHtml(art.clinical_takeaway)}</span></div>`);
      if (art.limitations) picoRows.push(`<div class="pico-row pico-limit"><span class="pico-key">Kısıtlılık</span><span class="pico-val">${escapeHtml(art.limitations)}</span></div>`);

      const tagsHtml = [
        ...assignedFolders.map((f) => `<span class="folder-tag">${escapeHtml(f)}</span>`),
        ...(art.tags || []).map((t) => `<button class="sub-tag" data-action="filter-tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`),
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
              ? `<div class="note-editor"><textarea class="note-textarea" placeholder="Danışan pratiği veya sunum için kısa notunuz...">${escapeHtml(userNote)}</textarea><div class="note-editor-actions"><button class="btn-outline btn-compact" data-action="close-note">Vazgeç</button><button class="btn-primary btn-compact" data-action="save-note">Kaydet</button></div></div>`
              : ""
          }

          <div class="card-actions">
            <div class="card-actions-left">
              <button class="card-action-btn" data-action="listen">Dinle</button>
              <button class="card-action-btn" data-action="slides">Sunum</button>
              <button class="card-action-btn" data-action="citation">Kaynakça</button>
              <button class="card-action-btn" data-action="open-note">${userNote ? "Notu Düzenle" : "Not"}</button>
              <button class="card-action-btn" data-action="share">Paylaş</button>
              <a class="card-action-btn" href="${escapeHtml(buildErrorReportUrl(art))}" target="_blank" rel="noopener">Hata</a>
            </div>
            ${art.url ? `<a class="card-read-link" data-action="track-read" href="${escapeHtml(art.url)}" target="_blank" rel="noopener">Yayına Git →</a>` : ""}
          </div>
        </article>`;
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
  const lines = [`*${art.title_tr || art.title}*`, `${art.evidence_level} · ${art.category} · ${art.journal}`];
  if (art.population) lines.push(`Popülasyon: ${art.population}`);
  if (art.intervention) lines.push(`Müdahale: ${art.intervention}`);
  if (art.key_finding) lines.push(`Bulgu: ${art.key_finding}`);
  if (art.clinical_takeaway) lines.push(`Klinik Not: ${art.clinical_takeaway}`);
  if (art.url) lines.push(`Kaynak: ${art.url}`);
  lines.push(`Uygulamada Aç: ${deepLink}`);
  return lines.join("\n");
}

function buildDigestText(limit) {
  const top = [...state.allArticles]
    .sort((a, b) => (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7)) || String(b.published_date || "").localeCompare(String(a.published_date || "")))
    .slice(0, limit);
  const recipient = state.meta.recipient_name || "Dyt. Aydan Bilgin";
  const now = new Date();
  const dateLabel = `${now.getDate()} ${TURKISH_MONTHS_FULL[now.getMonth()]} ${now.getFullYear()}`;
  const header = `*Günlük Kanıta Dayalı Beslenme Bülteni*\n${recipient} · ${dateLabel}\nKaynaklar: PubMed · ScienceDirect · Europe PMC\n────────────────────\n\n`;
  return header + top.map((art, i) => `${i + 1}. ${buildShareText(art)}`).join("\n\n") + "\n\n────────────────────\nBilgilendirme amaçlıdır; bireysel tıbbi tanı veya tedavi yerine geçmez.";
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
  if (idx >= state.visibleCount) { state.visibleCount = idx + 5; renderCards(); }
  const el = Array.from(els.articlesContainer.querySelectorAll(".study-card")).find((c) => c.dataset.id === targetId);
  if (el) {
    el.classList.add("is-highlighted");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el.classList.remove("is-highlighted"), 4000);
  }
}
window.addEventListener("hashchange", focusDeepLinkedArticle);

// ==================== VERİ YÜKLEME ====================

function mergeCustomArticles(articles) {
  const custom = loadJson(STORAGE_KEYS.customArticles, []);
  if (!custom.length) return articles;
  const seen = new Set(articles.map((a) => a.id));
  return [...custom.filter((c) => !seen.has(c.id)), ...articles];
}

async function loadStaticArchive(showSuccessToast = false) {
  try {
    const res = await fetch(`./data/articles.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Veri alınamadı");
    const payload = await res.json();
    state.meta = payload.meta || {};
    state.allArticles = mergeCustomArticles(payload.articles || []);
    saveJson(STORAGE_KEYS.offlineCache, payload);
    if (showSuccessToast) showToast(`Güncel: ${state.allArticles.length} Türkçe çalışma yüklendi.`);
  } catch {
    const cached = loadJson(STORAGE_KEYS.offlineCache, null);
    if (cached && Array.isArray(cached.articles)) {
      state.meta = cached.meta || {};
      state.allArticles = mergeCustomArticles(cached.articles);
      showToast("Çevrimdışı önbellekten yüklendi.");
    } else {
      showToast("Çalışmalar yüklenemedi. İnternet bağlantınızı kontrol edin.", true);
    }
  }
  renderHeaderMeta();
  renderSubTagPicker();
  renderWeeklyHabits();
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
  renderWeeklyHabits();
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
    showToast(`Tamamlandı: ${data.new_added} yeni çalışma.`);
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
  state.segment = "value";
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  els.dateRangeFilter.value = "all";
  els.evidenceFilter.value = "Tümü";
  els.sourceFilter.value = "Tümü";
  document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.segment === "value"));
  els.categoryPills.querySelectorAll(".cat-chip").forEach((c) => c.classList.toggle("active", c.dataset.category === "Tümü"));
  renderSubTagPicker();
  applyFiltersAndRender();
}

function closeSheet(id) {
  document.getElementById(id)?.classList.add("hidden");
}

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
      (f) => `<button type="button" class="folder-check-row ${assigned.has(f) ? "checked" : ""}" data-assign-folder="${escapeHtml(f)}"><span>${escapeHtml(f)}</span><span>${assigned.has(f) ? "Kayıtlı" : "+ Ekle"}</span></button>`
    )
    .join("");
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

document.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", () => closeSheet(el.dataset.close)));
document.querySelectorAll("[data-view]").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.view)));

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

els.playBriefingBtn.addEventListener("click", () => {
  const top5 = state.filteredArticles.slice(0, 5);
  playAudioQueue(top5, 0);
});

els.refreshCloudBtn.addEventListener("click", triggerRefresh);
els.liveScanBtn.addEventListener("click", triggerRefresh);

els.audioPrevBtn.addEventListener("click", () => {
  if (state.audioIndex > 0) { state.audioIndex -= 1; speakCurrentTrack(); }
});
els.audioNextBtn.addEventListener("click", () => {
  if (state.audioIndex + 1 < state.audioQueue.length) { state.audioIndex += 1; speakCurrentTrack(); }
});
els.audioPlayPauseBtn.addEventListener("click", () => {
  if (!("speechSynthesis" in window)) return;
  if (state.audioPaused) {
    window.speechSynthesis.resume();
    state.audioPaused = false;
    els.audioIconPause.classList.remove("hidden");
    els.audioIconPlay.classList.add("hidden");
  } else {
    window.speechSynthesis.pause();
    state.audioPaused = true;
    els.audioIconPause.classList.add("hidden");
    els.audioIconPlay.classList.remove("hidden");
  }
});
els.audioRateBtn.addEventListener("click", () => {
  state.audioRateIdx = (state.audioRateIdx + 1) % AUDIO_RATES.length;
  els.audioRateBtn.textContent = `${AUDIO_RATES[state.audioRateIdx]}x`;
  if (state.audioQueue.length) speakCurrentTrack();
});
els.audioCloseBtn.addEventListener("click", stopAudioPlayback);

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

els.exportFolderReviewBtn.addEventListener("click", exportActiveFolderReviewDoc);

els.folderAssignList.addEventListener("click", (e) => {
  const row = e.target.closest("[data-assign-folder]");
  if (!row || !state.assignArticleId) return;
  toggleArticleInFolder(state.assignArticleId, row.dataset.assignFolder);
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
  searchTimer = setTimeout(() => { state.query = els.searchInput.value; applyFiltersAndRender(); }, 180);
});

els.clearSearchBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  state.query = "";
  applyFiltersAndRender();
});

els.filterSheetBtn.addEventListener("click", () => { renderSubTagPicker(); els.filterSheet.classList.remove("hidden"); });
els.dateRangeFilter.addEventListener("change", () => { state.dateRange = els.dateRangeFilter.value; applyFiltersAndRender(); });
els.evidenceFilter.addEventListener("change", () => { state.evidenceLevel = els.evidenceFilter.value; applyFiltersAndRender(); });
els.sourceFilter.addEventListener("change", () => { state.source = els.sourceFilter.value; applyFiltersAndRender(); });
els.subTagPicker.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-subtag]");
  if (!chip) return;
  state.subTag = state.subTag === chip.dataset.subtag ? "" : chip.dataset.subtag;
  renderSubTagPicker();
  applyFiltersAndRender();
});
els.resetFiltersSheetBtn.addEventListener("click", () => { resetAllFilters(); closeSheet("filterSheet"); });

els.activeFilterChips.addEventListener("click", (e) => {
  const tag = e.target.closest("[data-clear]");
  if (!tag) return;
  const k = tag.dataset.clear;
  if (k === "dateRange") { state.dateRange = "all"; els.dateRangeFilter.value = "all"; }
  if (k === "evidenceLevel") { state.evidenceLevel = "Tümü"; els.evidenceFilter.value = "Tümü"; }
  if (k === "source") { state.source = "Tümü"; els.sourceFilter.value = "Tümü"; }
  if (k === "subTag") state.subTag = "";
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

  if (action === "open-folder-assign") openFolderAssignModal(art);
  else if (action === "listen") playAudioQueue([art], 0);
  else if (action === "slides") openSlidesModal(art);
  else if (action === "citation") openCitationModal(art);
  else if (action === "track-read") recordHabit("read", aid);
  else if (action === "share") await shareOrCopy(art.title_tr || art.title, buildShareText(art));
  else if (action === "filter-tag") { state.subTag = state.subTag === el.dataset.tag ? "" : el.dataset.tag; applyFiltersAndRender(); }
  else if (action === "open-note") { state.openNotes.add(aid); renderCards(); }
  else if (action === "close-note") { state.openNotes.delete(aid); renderCards(); }
  else if (action === "save-note") {
    const val = (card.querySelector(".note-textarea")?.value || "").trim();
    if (val) state.notes[aid] = val; else delete state.notes[aid];
    saveJson(STORAGE_KEYS.notes, state.notes);
    if (!state.staticMode) {
      fetch(`/api/articles/${encodeURIComponent(aid)}/note`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: val }) }).catch(() => {});
    }
    state.openNotes.delete(aid);
    renderCards();
    showToast("Klinik not kaydedildi.");
  }
});

// Klinik Sor & Link Özetle
els.askForm.addEventListener("submit", (e) => { e.preventDefault(); handleClinicalAsk(els.askInput.value); });
els.askSuggestions.addEventListener("click", (e) => {
  const btn = e.target.closest(".suggest-chip");
  if (!btn) return;
  els.askInput.value = btn.textContent;
  handleClinicalAsk(btn.textContent);
});
els.linkSummarizeForm.addEventListener("submit", (e) => { e.preventDefault(); handleSummarizeLink(els.linkInput.value); });

// Sesli Not
els.voiceRecordBtn.addEventListener("click", toggleVoiceRecording);
els.saveVoiceNoteBtn.addEventListener("click", () => {
  const txt = els.voiceTranscript.value.trim();
  if (!txt) return;
  state.voiceNotes.unshift({ date: new Date().toLocaleString("tr-TR"), text: txt });
  saveJson(STORAGE_KEYS.voiceNotes, state.voiceNotes.slice(0, 30));
  els.voiceTranscript.value = "";
  renderVoiceNotes();
  showToast("Sesli not kaydedildi.");
});
els.structureVoiceBtn.addEventListener("click", async () => {
  const txt = els.voiceTranscript.value.trim();
  if (!txt) return;
  if (!getDeviceGeminiKey()) {
    showToast("Yapılandırma için Ayarlar'dan ücretsiz Gemini anahtarı ekleyebilirsiniz.", true);
    return;
  }
  els.structureVoiceBtn.disabled = true;
  els.structureVoiceBtn.textContent = "Düzenleniyor...";
  try {
    const parsed = await callDeviceGeminiJson(
      `Aşağıdaki dikte edilmiş diyetisyen kongre/eğitim notunu düzenli Türkçe maddelere (Özet, Ana Fikirler, Yapılacaklar) dönüştür. Yalnızca {"structured": "..."} JSON döndür.\nNot: ${txt}`
    );
    if (parsed.structured) els.voiceTranscript.value = parsed.structured;
    showToast("Not yapılandırıldı.");
  } catch {
    showToast("Düzenleme başarısız oldu.", true);
  } finally {
    els.structureVoiceBtn.disabled = false;
    els.structureVoiceBtn.textContent = "Yapay Zeka ile Düzenle";
  }
});
els.savedVoiceNotesList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-del-voice]");
  if (!btn) return;
  state.voiceNotes.splice(Number(btn.dataset.delVoice), 1);
  saveJson(STORAGE_KEYS.voiceNotes, state.voiceNotes);
  renderVoiceNotes();
});

// Sunum, Kaynakça, Bülten, Ayarlar
els.printSlidesBtn.addEventListener("click", () => window.print());
els.downloadSlideDocBtn.addEventListener("click", () => {
  if (!state.activeSlideArticle) return;
  const art = state.activeSlideArticle;
  const title = art.title_tr || art.title;
  const html = `<h1>${escapeHtml(title)}</h1><p><strong>${escapeHtml(art.evidence_level)}</strong> · ${escapeHtml(art.journal)} (${escapeHtml((art.published_date || "").slice(0, 4))})</p>${art.population ? `<h2>Popülasyon</h2><p>${escapeHtml(art.population)}</p>` : ""}${art.intervention ? `<h2>Müdahale</h2><p>${escapeHtml(art.intervention)}</p>` : ""}<h2>Temel Bulgular</h2><p>${escapeHtml(art.key_finding)}</p><h2>Klinik Pratik Notu</h2><p>${escapeHtml(art.clinical_takeaway)}</p>${art.limitations ? `<h2>Kısıtlılık</h2><p>${escapeHtml(art.limitations)}</p>` : ""}<h2>Kaynakça (APA 7)</h2><p>${escapeHtml(formatApaCitation(art))}</p>`;
  downloadWordHtml(`Sunum_${art.id.replace(/[^a-z0-9]/gi, "_")}.doc`, title, html);
  showToast("Word (.doc) sunum özeti indirildi.");
});

els.copyApaBtn.addEventListener("click", async () => { await navigator.clipboard.writeText(els.citationApaText.textContent); showToast("APA 7 kaynakçası kopyalandı."); });
els.copyVancouverBtn.addEventListener("click", async () => { await navigator.clipboard.writeText(els.citationVancouverText.textContent); showToast("Vancouver kaynakçası kopyalandı."); });

els.desktopDigestBtn.addEventListener("click", () => {
  els.digestModal.classList.remove("hidden");
  els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5));
});
els.digestLimit.addEventListener("change", () => { els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5)); });
els.shareDigestBtn.addEventListener("click", () => shareOrCopy("Günlük Beslenme Bülteni", els.digestPreviewText.textContent));

els.installAppBtn.addEventListener("click", handleInstallClick);
els.openInstallFromSettings.addEventListener("click", () => { closeSheet("settingsModal"); handleInstallClick(); });
els.themeToggleBtn.addEventListener("click", () => applyTheme((document.documentElement.getAttribute("data-theme") || "light") === "dark" ? "light" : "dark"));
els.loadMoreBtn.addEventListener("click", () => { state.visibleCount += PAGE_SIZE; renderCards(); });
els.scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
window.addEventListener("scroll", () => els.scrollTopBtn.classList.toggle("hidden", window.scrollY < 450));

els.settingsBtn.addEventListener("click", async () => {
  els.settingsModal.classList.remove("hidden");
  if (!state.staticMode) {
    const res = await fetch("/api/settings");
    const data = await res.json();
    els.inputRecipient.value = data.recipient_name || "Dyt. Aydan Bilgin";
    els.inputGeminiKey.value = "";
    els.inputGeminiModel.value = data.gemini_model || "gemini-3.5-flash-lite";
    els.geminiKeyHint.textContent = data.gemini_configured ? `Lokal anahtar aktif (${data.gemini_key_masked})` : "Henüz anahtar tanımlanmadı.";
  } else {
    els.inputRecipient.value = state.meta.recipient_name || "Dyt. Aydan Bilgin";
    els.inputGeminiKey.value = "";
    els.inputGeminiModel.value = getDeviceGeminiModel();
    const k = getDeviceGeminiKey();
    els.geminiKeyHint.textContent = k
      ? `Bu cihazda kayıtlı Gemini anahtarı aktif (...${k.slice(-5)}). Yalnızca bu cihazda saklanır.`
      : "İsteğe bağlı: Canlı Klinik Sor ve Link Özetle için ücretsiz Gemini anahtarınızı bu cihaza kaydedebilirsiniz.";
  }
});

els.settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.staticMode) {
    const payload = { recipient_name: els.inputRecipient.value, gemini_model: els.inputGeminiModel.value };
    if (els.inputGeminiKey.value.trim()) payload.gemini_api_key = els.inputGeminiKey.value.trim();
    const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (res.ok) { closeSheet("settingsModal"); showToast("Ayarlar kaydedildi."); }
  } else {
    if (els.inputGeminiKey.value.trim()) localStorage.setItem(STORAGE_KEYS.deviceGeminiKey, els.inputGeminiKey.value.trim());
    localStorage.setItem(STORAGE_KEYS.deviceGeminiModel, els.inputGeminiModel.value);
    closeSheet("settingsModal");
    updateAskModeHint();
    showToast("Cihaz ayarları kaydedildi.");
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
    await loadFromLocalApi(false);
  } catch {
    state.staticMode = true;
    await loadStaticArchive(false);
  }
  updateAskModeHint();
  focusDeepLinkedArticle();
})();
