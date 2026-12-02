/* ==========================================================================
   Dyt. Aydan Bilgin — Faz 1: Klinik Özet, Stüdyo Kadın Sesi MP3 (<audio> +
   MediaSession API), Apple News Reader View (A-/A+, Sepya/Koyu), Top 10,
   8 Konu Dosyası, Kaynakçalı Klinik Sor, SM-2 Bilgi Kartları, Klasörler
   ========================================================================== */

const TURKISH_MONTHS_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const TURKISH_MONTHS_FULL = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

const STORAGE_KEYS = {
  folders: "aydan_folders_v2",
  articleFolders: "aydan_article_folders_v2",
  notes: "aydan_diet_notes_v1",
  theme: "aydan_theme_v2",
  fontSize: "aydan_reader_font_v1",
  offlineCache: "aydan_offline_articles_v2",
  offlineSynthesis: "aydan_offline_synthesis_v1",
  legacyBookmarks: "aydan_diet_bookmarks_v1",
  deviceGeminiKey: "aydan_device_gemini_key_v1",
  deviceGeminiModel: "aydan_device_gemini_model_v1",
  flashcardState: "aydan_flashcards_sm2_v1",
  weeklyHabits: "aydan_weekly_habits_v1",
};

const DEFAULT_FOLDERS = ["Favorilerim", "PKOS Danışanları", "Sunum Kaynakları"];
const PAGE_SIZE = 20;
const AUDIO_RATES = [0.9, 1.0, 1.2, 1.5];
const FONT_SIZES = [15, 16.5, 18.5, 20];

const state = {
  staticMode: false,
  activeView: "explore", // explore | ask | study | folders
  allArticles: [],
  filteredArticles: [],
  synthesis: null,
  meta: {},
  segment: "value", // value | newest | week
  category: "Tümü",
  dateRange: "all",
  evidenceLevel: "Tümü",
  source: "Tümü",
  subTag: "",
  query: "",
  activeFolder: "Tümü",
  visibleCount: PAGE_SIZE,
  folders: [],
  articleFolders: {},
  notes: {},
  flashcardProgress: {},
  flashcardQueue: [],
  flashcardIndex: 0,
  flashcardRevealed: false,
  weeklyHabits: { weekKey: "", reads: [], audios: 0, cards: 0 },
  audioPlaylist: [], // [{ title, subtitle, audioUrl, fallbackScript }]
  audioIndex: 0,
  audioRateIdx: 1,
  usingSpeechFallback: false,
  readerArticle: null,
  readerFontIdx: 1,
  activeTopic: null,
  assignArticleId: null,
  deferredInstallPrompt: null,
};

const els = {
  recipientTitle: document.getElementById("recipientTitle"),
  headerMeta: document.getElementById("headerMeta"),
  viewFeed: document.getElementById("viewFeed"),
  viewAsk: document.getElementById("viewAsk"),
  viewStudy: document.getElementById("viewStudy"),
  yearlyOverviewBlock: document.getElementById("yearlyOverviewBlock"),
  briefingSub: document.getElementById("briefingSub"),
  playBriefingBtn: document.getElementById("playBriefingBtn"),
  weeklyHabitText: document.getElementById("weeklyHabitText"),
  refreshCloudBtn: document.getElementById("refreshCloudBtn"),
  top10Strip: document.getElementById("top10Strip"),
  topicsGrid: document.getElementById("topicsGrid"),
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
  habitReads: document.getElementById("habitReads"),
  habitAudios: document.getElementById("habitAudios"),
  habitCards: document.getElementById("habitCards"),
  fcCounter: document.getElementById("fcCounter"),
  flashcardStage: document.getElementById("flashcardStage"),
  nativeAudio: document.getElementById("nativeAudio"),
  audioBar: document.getElementById("audioBar"),
  audioTrackPos: document.getElementById("audioTrackPos"),
  audioTrackTitle: document.getElementById("audioTrackTitle"),
  audioBack15Btn: document.getElementById("audioBack15Btn"),
  audioPlayPauseBtn: document.getElementById("audioPlayPauseBtn"),
  audioIconPause: document.getElementById("audioIconPause"),
  audioIconPlay: document.getElementById("audioIconPlay"),
  audioFwd15Btn: document.getElementById("audioFwd15Btn"),
  audioNextBtn: document.getElementById("audioNextBtn"),
  audioRateBtn: document.getElementById("audioRateBtn"),
  audioCloseBtn: document.getElementById("audioCloseBtn"),
  audioCurrentTime: document.getElementById("audioCurrentTime"),
  audioScrubber: document.getElementById("audioScrubber"),
  audioDuration: document.getElementById("audioDuration"),
  readerModal: document.getElementById("readerModal"),
  readerCloseBtn: document.getElementById("readerCloseBtn"),
  readerFontDown: document.getElementById("readerFontDown"),
  readerFontUp: document.getElementById("readerFontUp"),
  readerArticleBody: document.getElementById("readerArticleBody"),
  readerBottomBar: document.getElementById("readerBottomBar"),
  topicModal: document.getElementById("topicModal"),
  topicCloseBtn: document.getElementById("topicCloseBtn"),
  topicPlayAudioBtn: document.getElementById("topicPlayAudioBtn"),
  topicModalBody: document.getElementById("topicModalBody"),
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
  openInstallFromSettings: document.getElementById("openInstallFromSettings"),
  toast: document.getElementById("toast"),
};

// ==================== YARDIMCILAR ====================

function loadJson(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function saveJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function highlightClinicalNumbers(rawText) {
  // Doz (2000 mg, 15 g/gün), süre (12 hafta, 6 ay), oran (%18, -%0.64) ve n=2.410 ifadelerini kalın vurgular
  const safe = escapeHtml(rawText);
  return safe.replace(
    /(-?%\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?%|\bn\s*=\s*[\d.,]+|\b\d+(?:[.,]\d+)?\s?(?:mg\/gün|g\/gün|mcg\/gün|mg|mcg|IU|kcal|hafta|ay|yıl|gün|kg|cm|mmHg|mg\/dL)\b)/gi,
    '<strong class="num-hl">$1</strong>'
  );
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
  const year = Number(m[1]), monthIdx = Number(m[2]) - 1, day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (dateStr > todayIso) return `${TURKISH_MONTHS_SHORT[monthIdx]} ${year} (Erken)`;
  return year === new Date().getFullYear()
    ? `${day} ${TURKISH_MONTHS_SHORT[monthIdx]}`
    : `${day} ${TURKISH_MONTHS_SHORT[monthIdx]} ${year}`;
}

function formatUpdatedLabel(isoStr) {
  if (!isoStr) return "";
  try {
    const dt = new Date(isoStr);
    const hhmm = dt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (dt.toDateString() === new Date().toDateString()) return `Bugün ${hhmm}`;
    return `${dt.getDate()} ${TURKISH_MONTHS_SHORT[dt.getMonth()]} ${hhmm}`;
  } catch { return ""; }
}

function formatTimeSec(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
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
  return `${d.getFullYear()}-W${Math.ceil(((d - onejan) / 86400000 + onejan.getDay() + 1) / 7)}`;
}

function recordHabit(type, id = null) {
  const wk = getCurrentWeekKey();
  if (state.weeklyHabits.weekKey !== wk) state.weeklyHabits = { weekKey: wk, reads: [], audios: 0, cards: 0 };
  if (type === "read" && id && !state.weeklyHabits.reads.includes(id)) state.weeklyHabits.reads.push(id);
  else if (type === "audio") state.weeklyHabits.audios += 1;
  else if (type === "card") state.weeklyHabits.cards += 1;
  saveJson(STORAGE_KEYS.weeklyHabits, state.weeklyHabits);
  renderWeeklyHabits();
}

function renderWeeklyHabits() {
  const r = (state.weeklyHabits.reads || []).length;
  const a = state.weeklyHabits.audios || 0;
  const c = state.weeklyHabits.cards || 0;
  if (els.weeklyHabitText) els.weeklyHabitText.textContent = `Bu hafta: ${r} okuma · ${a} sesli özet · ${c} bilgi kartı`;
  if (els.habitReads) els.habitReads.textContent = `${r} / 5`;
  if (els.habitAudios) els.habitAudios.textContent = `${a} / 3`;
  if (els.habitCards) els.habitCards.textContent = `${c} / 10`;
}

// ==================== TEMA, YAZI BOYUTU & PWA ====================

function applyTheme(theme) {
  const valid = ["light", "sepia", "dark"].includes(theme) ? theme : "light";
  document.documentElement.setAttribute("data-theme", valid);
  els.themeIconMoon?.classList.toggle("hidden", valid === "dark");
  els.themeIconSun?.classList.toggle("hidden", valid !== "dark");
  document.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.setTheme === valid);
  });
  const colors = { light: "#0f5e4d", sepia: "#255a49", dark: "#0e1110" };
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors[valid]);
  saveJson(STORAGE_KEYS.theme, valid);
}

function applyReaderFontSize(idx) {
  state.readerFontIdx = Math.max(0, Math.min(FONT_SIZES.length - 1, idx));
  document.documentElement.style.setProperty("--reader-font-size", `${FONT_SIZES[state.readerFontIdx]}px`);
  saveJson(STORAGE_KEYS.fontSize, state.readerFontIdx);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); state.deferredInstallPrompt = e; });

function updateOnlineStatus() { els.offlineBanner?.classList.toggle("hidden", navigator.onLine !== false); }
window.addEventListener("online", () => { updateOnlineStatus(); showToast("İnternet bağlantısı geri geldi."); });
window.addEventListener("offline", () => { updateOnlineStatus(); showToast("Çevrimdışı mod aktif."); });
updateOnlineStatus();

function switchView(view) {
  state.activeView = view;
  const isFeedLike = view === "explore" || view === "folders";
  els.viewFeed.classList.toggle("hidden", !isFeedLike);
  els.filterSheetBtn.classList.toggle("hidden", !isFeedLike);
  els.viewAsk.classList.toggle("hidden", view !== "ask");
  els.viewStudy.classList.toggle("hidden", view !== "study");
  els.yearlyOverviewBlock.classList.toggle("hidden", view !== "explore");
  els.folderBar.classList.toggle("hidden", view !== "folders");

  document.querySelectorAll("[data-view]").forEach((btn) => btn.classList.toggle("active", btn.dataset.view === view));
  if (isFeedLike) applyFiltersAndRender();
  if (view === "study") { buildFlashcardQueue(); renderFlashcard(); renderWeeklyHabits(); }
  if (view === "ask") updateAskModeHint();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ==================== STÜDYO KADIN SESİ MP3 OYNATICI (HTML5 <audio> + MediaSession API) ====================

function syncPlayPauseIcon(isPlaying) {
  els.audioIconPause.classList.toggle("hidden", !isPlaying);
  els.audioIconPlay.classList.toggle("hidden", isPlaying);
}

function updateMediaSession(track) {
  if (!("mediaSession" in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: `${state.meta.recipient_name || "Dyt. Aydan Bilgin"} · Klinik Özet`,
      album: track.subtitle || "Kanıta Dayalı Beslenme",
      artwork: [
        { src: "./icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "./icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
    navigator.mediaSession.setActionHandler("play", () => els.nativeAudio.play().catch(() => {}));
    navigator.mediaSession.setActionHandler("pause", () => els.nativeAudio.pause());
    navigator.mediaSession.setActionHandler("seekbackward", () => { els.nativeAudio.currentTime = Math.max(0, els.nativeAudio.currentTime - 15); });
    navigator.mediaSession.setActionHandler("seekforward", () => { els.nativeAudio.currentTime = Math.min(els.nativeAudio.duration || 0, els.nativeAudio.currentTime + 15); });
    navigator.mediaSession.setActionHandler("nexttrack", () => playNextAudioChapter());
  } catch { /* ignore unsupported handlers */ }
}

function stopAudioPlayer() {
  els.nativeAudio.pause();
  els.nativeAudio.removeAttribute("src");
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  state.audioPlaylist = [];
  state.usingSpeechFallback = false;
  els.audioBar.classList.add("hidden");
}

function startAudioPlaylist(tracks, startIdx = 0) {
  if (!tracks || !tracks.length) {
    showToast("Bu içerik için sesli özet henüz hazır değil.", true);
    return;
  }
  state.audioPlaylist = tracks;
  state.audioIndex = startIdx;
  els.audioBar.classList.remove("hidden");
  playCurrentAudioTrack();
}

function playCurrentAudioTrack() {
  const track = state.audioPlaylist[state.audioIndex];
  if (!track) { stopAudioPlayer(); return; }

  els.audioTrackPos.textContent =
    state.audioPlaylist.length > 1
      ? `Stüdyo Kadın Sesi · Bölüm ${state.audioIndex + 1} / ${state.audioPlaylist.length}`
      : `Stüdyo Kadın Sesi · ${track.subtitle || "Klinik Özet"}`;
  els.audioTrackTitle.textContent = track.title;
  els.audioScrubber.value = 0;
  els.audioCurrentTime.textContent = "00:00";
  els.audioDuration.textContent = "00:00";

  if ("speechSynthesis" in window) window.speechSynthesis.cancel();

  if (track.audioUrl) {
    state.usingSpeechFallback = false;
    els.nativeAudio.src = track.audioUrl;
    els.nativeAudio.playbackRate = AUDIO_RATES[state.audioRateIdx] || 1.0;
    updateMediaSession(track);
    els.nativeAudio
      .play()
      .then(() => syncPlayPauseIcon(true))
      .catch(() => {
        syncPlayPauseIcon(false);
        showToast("Ses başlatılamadı; oynat tuşuna dokunun.");
      });
    return;
  }

  // MP3 bulunmayan eski tekil kartlar için kadın ses tercihli yedek okuma
  if ("speechSynthesis" in window && track.fallbackScript) {
    state.usingSpeechFallback = true;
    const utter = new SpeechSynthesisUtterance(track.fallbackScript);
    utter.lang = "tr-TR";
    utter.rate = AUDIO_RATES[state.audioRateIdx] || 1.0;
    const voices = window.speechSynthesis.getVoices();
    const preferredFemale =
      voices.find((v) => /emel|yelda|seda|filiz|google türkçe/i.test(v.name || "")) ||
      voices.find((v) => (v.lang || "").toLowerCase().startsWith("tr"));
    if (preferredFemale) utter.voice = preferredFemale;
    utter.onend = () => { recordHabit("audio"); playNextAudioChapter(); };
    syncPlayPauseIcon(true);
    window.speechSynthesis.speak(utter);
  } else {
    showToast("Bu çalışma için ses dosyası hazırlanıyor.", true);
    stopAudioPlayer();
  }
}

function playNextAudioChapter() {
  if (state.audioIndex + 1 < state.audioPlaylist.length) {
    state.audioIndex += 1;
    playCurrentAudioTrack();
  } else {
    showToast("Sesli özet tamamlandı.");
    stopAudioPlayer();
  }
}

els.nativeAudio.addEventListener("timeupdate", () => {
  const cur = els.nativeAudio.currentTime || 0;
  const dur = els.nativeAudio.duration || 0;
  els.audioCurrentTime.textContent = formatTimeSec(cur);
  if (dur > 0) {
    els.audioDuration.textContent = formatTimeSec(dur);
    els.audioScrubber.value = (cur / dur) * 100;
  }
});
els.nativeAudio.addEventListener("loadedmetadata", () => {
  if (els.nativeAudio.duration) els.audioDuration.textContent = formatTimeSec(els.nativeAudio.duration);
});
els.nativeAudio.addEventListener("play", () => syncPlayPauseIcon(true));
els.nativeAudio.addEventListener("pause", () => syncPlayPauseIcon(false));
els.nativeAudio.addEventListener("ended", () => {
  recordHabit("audio");
  playNextAudioChapter();
});
els.audioScrubber.addEventListener("input", () => {
  if (!state.usingSpeechFallback && els.nativeAudio.duration) {
    els.nativeAudio.currentTime = (Number(els.audioScrubber.value) / 100) * els.nativeAudio.duration;
  }
});

// ==================== SON 1 YILIN ÖZETİ: TOP 10 & 8 KONU DOSYASI ====================

function renderYearlyOverview() {
  const syn = state.synthesis;
  if (!syn) return;

  // 1. Top 10 Yatay Özet Şeridi
  const top10 = syn.top_10 || [];
  els.top10Strip.innerHTML = top10
    .map(
      (c, i) => `
      <div class="top10-card" role="listitem" data-open-study="${escapeHtml(c.id)}">
        <div class="top10-head">
          <span class="top10-rank">${String(i + 1).padStart(2, "0")}</span>
          <span class="ev-pill ${evidenceClass(c.evidence_level)}">${escapeHtml(shortEvidenceLabel(c.evidence_level))}</span>
        </div>
        <h4 class="top10-title">${escapeHtml(c.title_tr)}</h4>
        <p class="top10-decision">${highlightClinicalNumbers(c.decision_line)}</p>
        <div class="top10-patient"><strong>Danışana:</strong> ${escapeHtml(c.patient_script)}</div>
      </div>`
    )
    .join("");

  // 2. 8 Canlı Klinik Konu Dosyası
  const topics = syn.topics || [];
  els.topicsGrid.innerHTML = topics
    .map(
      (t) => `
      <button type="button" class="topic-tile" data-open-topic="${escapeHtml(t.slug)}">
        <span class="topic-tile-title">${escapeHtml(t.short_title || t.title)}</span>
        <span class="topic-tile-meta">
          <span>${Number(t.study_count || 0)} çalışma</span>
          ${t.audio_url ? '<span class="topic-audio-dot">Sesli</span>' : ""}
        </span>
      </button>`
    )
    .join("");
}

function openTopicModal(slug) {
  const topic = (state.synthesis?.topics || []).find((t) => t.slug === slug);
  if (!topic) return;
  state.activeTopic = topic;
  els.topicPlayAudioBtn.classList.toggle("hidden", !topic.audio_url);

  const related = (topic.article_ids || [])
    .map((id) => state.allArticles.find((a) => a.id === id))
    .filter(Boolean);

  const relatedHtml = related
    .map(
      (a) => `
      <button type="button" class="ask-source-item" style="width:100%;text-align:left;cursor:pointer;" data-topic-open-article="${escapeHtml(a.id)}">
        <div class="ask-source-title">${escapeHtml(a.title_tr || a.title)}</div>
        <div class="ask-source-meta">${escapeHtml(a.evidence_level)} · ${escapeHtml(a.journal)} · ${escapeHtml(formatDateShort(a.published_date))}</div>
      </button>`
    )
    .join("");

  els.topicModalBody.innerHTML = `
    <div class="reader-kicker-row">
      <span class="ev-pill ev-sys">1 Yıllık Klinik Sentez</span>
      <span class="cat-label">${Number(topic.study_count || 0)} hakemli çalışma</span>
    </div>
    <h1 class="reader-h1" id="topicModalTitle">${escapeHtml(topic.title)}</h1>
    <div class="tldr-box">
      <div class="tldr-label">Son 1 Yılda Ne Değişti?</div>
      <p style="margin:0;">${highlightClinicalNumbers(topic.what_changed || topic.executive_summary)}</p>
    </div>
    <div class="pico-blocks">
      <div class="pico-block pb-res">
        <div class="pico-block-head">Genel Kanıt Özeti</div>
        <p>${highlightClinicalNumbers(topic.executive_summary)}</p>
      </div>
      <div class="pico-block pb-int">
        <div class="pico-block-head">Pratik Doz ve Porsiyon Yaklaşımı</div>
        <p>${highlightClinicalNumbers(topic.practical_protocol)}</p>
      </div>
      <div class="pico-block pb-prac">
        <div class="pico-block-head">Danışana Nasıl Anlatılır?</div>
        <p>${escapeHtml(topic.patient_explanation)}</p>
      </div>
      ${
        topic.watchouts
          ? `<div class="pico-block pb-warn"><div class="pico-block-head">Dikkat Edilecek Kısıtlılıklar</div><p>${escapeHtml(topic.watchouts)}</p></div>`
          : ""
      }
    </div>
    ${
      relatedHtml
        ? `<div class="reader-section-divider"><div class="briefing-kicker" style="margin-bottom:10px;">Dayanak Çalışmalar (${related.length})</div><div class="ask-sources">${relatedHtml}</div></div>`
        : ""
    }
  `;
  els.topicModal.classList.remove("hidden");
}

// ==================== APPLE NEWS READER VIEW (TAM OKUMA EKRANI) ====================

function buildWhatsappPatientSummary(art) {
  // Danışana doğrudan WhatsApp'tan gönderilebilecek 2-3 cümlelik sade Türkçe özet
  const top10Match = (state.synthesis?.top_10 || []).find((c) => c.id === art.id);
  const simpleBody = top10Match?.patient_script || art.clinical_takeaway || art.key_finding;
  const year = (art.published_date || "").slice(0, 4);
  return (
    `Merhaba, güncel bilimsel çalışmalardan sizinle paylaşmak istediğim kısa bir not:\n\n` +
    `*${art.title_tr || art.title}*\n` +
    `${simpleBody}\n\n` +
    `Kaynak: ${art.journal}${year ? ` (${year})` : ""}${art.url ? ` · ${art.url}` : ""}`
  );
}

function openReaderView(art) {
  if (!art) return;
  state.readerArticle = art;
  recordHabit("read", art.id);

  const year = (art.published_date || "").slice(0, 4);
  const assignedFolders = getFoldersForArticle(art.id);
  const userNote = state.notes[art.id] || art.user_note || "";

  els.readerArticleBody.innerHTML = `
    <div class="reader-kicker-row">
      <span class="ev-pill ${evidenceClass(art.evidence_level)}">${escapeHtml(art.evidence_level)}</span>
      <span class="cat-label">${escapeHtml(art.category)}</span>
      <span class="date-label">${escapeHtml(formatDateShort(art.published_date))}</span>
    </div>
    <h1 class="reader-h1" id="readerTitle">${escapeHtml(art.title_tr || art.title)}</h1>
    <p class="reader-byline">${escapeHtml(art.journal)} · ${escapeHtml(art.source)}${year ? ` · ${escapeHtml(year)}` : ""}</p>

    <!-- Önce Sonuç (TL;DR) -->
    <div class="tldr-box">
      <div class="tldr-label">Önce Sonuç (Klinik Özet)</div>
      <ul class="tldr-list">
        <li>${highlightClinicalNumbers(art.key_finding)}</li>
        <li><strong>Poliklinik Notu:</strong> ${highlightClinicalNumbers(art.clinical_takeaway)}</li>
      </ul>
    </div>

    <!-- İkonlu Yapılandırılmış PICO Blokları -->
    <div class="pico-blocks">
      ${
        art.population
          ? `<div class="pico-block pb-pop"><div class="pico-block-head">Kimler? (Popülasyon)</div><p>${highlightClinicalNumbers(art.population)}</p></div>`
          : ""
      }
      ${
        art.intervention
          ? `<div class="pico-block pb-int"><div class="pico-block-head">Ne Yapıldı? (Müdahale ve Doz)</div><p>${highlightClinicalNumbers(art.intervention)}</p></div>`
          : ""
      }
      <div class="pico-block pb-res">
        <div class="pico-block-head">Ne Bulundu? (Sayısal Sonuç)</div>
        <p>${highlightClinicalNumbers(art.key_finding)}</p>
      </div>
      <div class="pico-block pb-prac">
        <div class="pico-block-head">Poliklinik Notu</div>
        <p>${highlightClinicalNumbers(art.clinical_takeaway)}</p>
      </div>
      ${
        art.limitations
          ? `<div class="pico-block pb-warn"><div class="pico-block-head">Kısıtlılık ve Fonlama Uyarısı</div><p>${escapeHtml(art.limitations)}</p></div>`
          : ""
      }
    </div>

    <!-- Kişisel Not & Hata Bildir -->
    <div class="reader-section-divider">
      <div class="field-group">
        <label for="readerNoteInput">Kişisel Klinik Notunuz</label>
        <textarea id="readerNoteInput" class="reader-note-textarea" placeholder="Danışan görüşmesi için kısa notunuz...">${escapeHtml(userNote)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <a class="text-action-btn" style="color:var(--text-muted);" href="${escapeHtml(buildErrorReportUrl(art))}" target="_blank" rel="noopener">Özet kaynakla uyuşmuyor / Hata bildir</a>
          <button id="saveReaderNoteBtn" class="btn-outline btn-compact">Notu Kaydet</button>
        </div>
      </div>
    </div>
  `;

  const isSaved = assignedFolders.length > 0;
  els.readerBottomBar.innerHTML = `
    <button id="rbListenBtn" class="rb-btn rb-primary">Dinle${art.audio_url ? " (MP3)" : ""}</button>
    <button id="rbWhatsappBtn" class="rb-btn">Danışana WhatsApp Özeti</button>
    <button id="rbFolderBtn" class="rb-btn">${isSaved ? "Klasörde Kayıtlı" : "Klasöre Kaydet"}</button>
    <button id="rbCitationBtn" class="rb-btn">Kaynakça</button>
    ${art.url ? `<a class="rb-btn" href="${escapeHtml(art.url)}" target="_blank" rel="noopener">PubMed ↗</a>` : ""}
  `;

  document.getElementById("saveReaderNoteBtn")?.addEventListener("click", () => {
    const val = (document.getElementById("readerNoteInput")?.value || "").trim();
    if (val) state.notes[art.id] = val; else delete state.notes[art.id];
    saveJson(STORAGE_KEYS.notes, state.notes);
    showToast("Klinik not kaydedildi.");
  });

  document.getElementById("rbListenBtn")?.addEventListener("click", () => {
    startAudioPlaylist(
      [{ title: art.title_tr || art.title, subtitle: art.category, audioUrl: art.audio_url || "", fallbackScript: `${art.title_tr}. ${art.key_finding} ${art.clinical_takeaway}` }],
      0
    );
  });

  document.getElementById("rbWhatsappBtn")?.addEventListener("click", () => {
    shareOrCopy(art.title_tr || art.title, buildWhatsappPatientSummary(art));
  });

  document.getElementById("rbFolderBtn")?.addEventListener("click", () => openFolderAssignModal(art));
  document.getElementById("rbCitationBtn")?.addEventListener("click", () => openCitationModal(art));

  els.readerModal.classList.remove("hidden");
  els.readerModal.querySelector(".reader-scroll").scrollTop = 0;
}

// ==================== KLASÖR, CİHAZ GEMİNİ, KAYNAKÇA ====================

function initUserLocalData() {
  const savedFolders = loadJson(STORAGE_KEYS.folders, null);
  state.folders = Array.isArray(savedFolders) && savedFolders.length ? savedFolders : [...DEFAULT_FOLDERS];
  state.articleFolders = loadJson(STORAGE_KEYS.articleFolders, {});
  state.notes = loadJson(STORAGE_KEYS.notes, {});
  state.flashcardProgress = loadJson(STORAGE_KEYS.flashcardState, {});

  const wk = getCurrentWeekKey();
  const savedHabits = loadJson(STORAGE_KEYS.weeklyHabits, null);
  state.weeklyHabits = savedHabits && savedHabits.weekKey === wk ? savedHabits : { weekKey: wk, reads: [], audios: 0, cards: 0 };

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

function getDeviceGeminiKey() { return String(localStorage.getItem(STORAGE_KEYS.deviceGeminiKey) || "").trim(); }
function getDeviceGeminiModel() { return String(localStorage.getItem(STORAGE_KEYS.deviceGeminiModel) || "gemini-3.5-flash-lite").trim(); }

function updateAskModeHint() {
  if (!state.staticMode) els.askModeHint.textContent = "Lokal sunucu + canlı PubMed / Europe PMC aktif";
  else if (getDeviceGeminiKey()) els.askModeHint.textContent = "Canlı PubMed + Gemini kaynakçalı sentez aktif";
  else els.askModeHint.textContent = "Arşiv + canlı PubMed aktif (AI sentez için Ayarlar'dan ücretsiz Gemini anahtarı ekleyin)";
}

async function callDeviceGeminiJson(prompt) {
  const key = getDeviceGeminiKey();
  if (!key) throw new Error("NO_DEVICE_KEY");
  const models = [...new Set([getDeviceGeminiModel(), "gemini-3.5-flash-lite", "gemini-3.5-flash"].filter(Boolean))];
  let lastErr = null;
  for (const model of models) {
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
      if (text.trim()) return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim());
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error("Gemini yanıt veremedi.");
}

function getFoldersForArticle(aid) { return state.articleFolders[aid] || []; }
function getTotalSavedCount() { return Object.values(state.articleFolders).filter((a) => Array.isArray(a) && a.length > 0).length; }
function toggleArticleInFolder(aid, fname) {
  const s = new Set(getFoldersForArticle(aid));
  if (s.has(fname)) s.delete(fname); else s.add(fname);
  const arr = Array.from(s);
  if (arr.length) state.articleFolders[aid] = arr; else delete state.articleFolders[aid];
  saveJson(STORAGE_KEYS.articleFolders, state.articleFolders);
  updateSavedBadges();
}
function addNewFolder(name) {
  const c = String(name || "").trim();
  if (!c) return null;
  if (!state.folders.includes(c)) { state.folders.push(c); saveJson(STORAGE_KEYS.folders, state.folders); }
  renderFolderChips();
  return c;
}
function updateSavedBadges() {
  const count = getTotalSavedCount();
  [els.desktopFavCount, els.mobileFavBadge].forEach((b) => { if (b) { b.textContent = count; b.classList.toggle("hidden", count <= 0); } });
}
function renderFolderChips() {
  const counts = { Tümü: getTotalSavedCount() };
  state.folders.forEach((f) => { counts[f] = 0; });
  Object.values(state.articleFolders).forEach((l) => (l || []).forEach((f) => { counts[f] = (counts[f] || 0) + 1; }));
  els.folderChips.innerHTML = ["Tümü", ...state.folders]
    .map((n) => `<button class="cat-chip ${state.activeFolder === n ? "active" : ""}" data-folder="${escapeHtml(n)}">${escapeHtml(n)} (${counts[n] || 0})</button>`)
    .join("");
}

function formatApaCitation(art) {
  const year = (art.published_date || "").slice(0, 4) || "t.y.";
  const authors = (art.authors || []).length ? art.authors.slice(0, 3).join(", ") + (art.authors.length > 3 ? ", et al." : "") : art.source || "Yazar belirtilmemiş";
  return `${authors} (${year}). ${art.title}. ${art.journal}.${art.doi ? ` https://doi.org/${art.doi}` : art.url ? ` ${art.url}` : ""}`;
}
function formatVancouverCitation(art) {
  const year = (art.published_date || "").slice(0, 4) || "";
  const authors = (art.authors || []).length ? art.authors.slice(0, 3).join(", ") + (art.authors.length > 3 ? ", et al" : "") : art.source || "";
  return `${authors}. ${art.title}. ${art.journal}. ${year}.${art.doi ? ` doi:${art.doi}.` : ""}${art.pmid ? ` PMID: ${art.pmid}.` : ""}`.trim();
}
function openCitationModal(art) {
  els.citationApaText.textContent = formatApaCitation(art);
  els.citationVancouverText.textContent = formatVancouverCitation(art);
  els.citationModal.classList.remove("hidden");
}
function buildErrorReportUrl(art) {
  const repo = state.meta.repo_url || "https://github.com/yagib98/PubMed_Diet";
  return `${repo}/issues/new?title=${encodeURIComponent(`Özet Düzeltme: ${(art.title_tr || art.title).slice(0, 60)}`)}&body=${encodeURIComponent(`Makale ID: ${art.id}\nKaynak: ${art.url || "-"}\n\nNot:\n- `)}`;
}

// ==================== KAYNAKÇALI KLİNİK SOR ====================

async function searchEuropePmcLive(queryStr, pageSize = 4) {
  const url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + new URLSearchParams({
    query: `(${queryStr}) AND (SRC:MED) AND (PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Practice Guideline")`,
    format: "json", resultType: "core", pageSize: String(pageSize), sort: "P_PDATE_D desc",
  });
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.resultList?.result || []).map((item) => {
    const pmid = String(item.pmid || "").trim(), doi = String(item.doi || "").trim();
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
    if (!state.staticMode) {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }) });
      const data = await res.json();
      renderAskResult(data.answer, data.sources || []);
      return;
    }

    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    const localScored = state.allArticles
      .map((art) => {
        const hay = [art.title_tr, art.title, art.key_finding, art.clinical_takeaway, art.population, art.intervention, (art.tags || []).join(" ")].join(" ").toLowerCase();
        return { art, hits: words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0) };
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
      liveItems.forEach((it) => { if (it.url && !seenUrl.has(it.url) && sources.length < 6) { seenUrl.add(it.url); sources.push(it); } });
    } catch { /* offline */ }

    if (!sources.length) {
      renderAskResult("Bu soruyla doğrudan eşleşen hakemli bir çalışma bulunamadı. Farklı anahtar kelimelerle tekrar deneyebilirsiniz.", []);
      return;
    }

    let answerText = "";
    if (getDeviceGeminiKey()) {
      const numbered = sources.map((s, i) => `[${i + 1}] ${s.title} (${s.journal}, ${s.year}): ${s.summary}`).join("\n");
      const prompt = `Sen kanıta dayalı klinik beslenme uzmanısın. Soruyu YALNIZCA verilen numaralı gerçek kaynaklara dayanarak Türkçe yanıtla; her bulgunun sonuna [1], [2] koy. Uydurma bilgi ekleme. Yalnızca {"answer":"..."} JSON döndür.\nSoru: ${q}\nKaynaklar:\n${numbered}`;
      try { answerText = (await callDeviceGeminiJson(prompt)).answer || ""; } catch { answerText = "Eşleşen doğrulanmış bilimsel kaynaklar aşağıda listelendi:"; }
    } else {
      answerText = "Aşağıdaki gerçek hakemli çalışmalar sorunuzla eşleşti. Tek bir klinik sentez yanıtı almak için Ayarlar'dan ücretsiz Gemini anahtarınızı bu cihaza ekleyebilirsiniz.";
    }
    renderAskResult(answerText, sources);
  } catch {
    renderAskResult("Sorgu sırasında hata oluştu. İnternet bağlantınızı kontrol edin.", []);
  } finally {
    els.askSubmitBtn.disabled = false;
    els.askSubmitBtn.textContent = "Yanıtla";
  }
}

function renderAskResult(answer, sources) {
  const srcHtml = sources
    .map((s, i) => `<a class="ask-source-item" href="${escapeHtml(s.url || "#")}" target="_blank" rel="noopener"><div class="ask-source-title">[${i + 1}] ${escapeHtml(s.title)}</div><div class="ask-source-meta">${escapeHtml(s.evidence_level || "")} · ${escapeHtml(s.journal || "")} ${s.year ? `· ${escapeHtml(s.year)}` : ""}</div></a>`)
    .join("");
  els.askResultBox.innerHTML = `<div class="ask-answer">${highlightClinicalNumbers(answer)}</div>${srcHtml ? `<div class="ask-sources"><div class="briefing-kicker">Doğrulanmış Kaynaklar (${sources.length})</div>${srcHtml}</div>` : ""}`;
}

// ==================== SM-2 BİLGİ KARTLARI ====================

function buildFlashcardQueue() {
  const now = Date.now();
  state.flashcardQueue = state.allArticles
    .filter((a) => a.key_finding && a.clinical_takeaway)
    .map((art) => {
      const prog = state.flashcardProgress[art.id] || { due: 0 };
      return {
        art,
        q: art.flashcard_q || `${art.title_tr || art.title} çalışmasının poliklinik sonucu nedir?`,
        a: art.flashcard_a || `${art.key_finding} ${art.clinical_takeaway}`,
        due: prog.due || 0,
      };
    })
    .filter((x) => x.due <= now)
    .sort((a, b) => (b.art.client_relevance_score || 0) - (a.art.client_relevance_score || 0))
    .slice(0, 20);
  state.flashcardIndex = 0;
  state.flashcardRevealed = false;
}

function renderFlashcard() {
  const q = state.flashcardQueue;
  if (!q.length || state.flashcardIndex >= q.length) {
    els.fcCounter.textContent = "Tamamlandı";
    els.flashcardStage.innerHTML = `<div class="empty-state" style="padding:26px 16px;"><h3>Bugünkü bilgi kartlarınız tamamlandı</h3><p>Aralıklı tekrar planına göre kartlar zamanı geldiğinde yeniden açılacak.</p><button class="btn-outline btn-compact" id="resetFlashcardsBtn">Kartları Yeniden Karıştır</button></div>`;
    document.getElementById("resetFlashcardsBtn")?.addEventListener("click", () => { state.flashcardProgress = {}; saveJson(STORAGE_KEYS.flashcardState, {}); buildFlashcardQueue(); renderFlashcard(); });
    return;
  }
  const cur = q[state.flashcardIndex];
  els.fcCounter.textContent = `${state.flashcardIndex + 1} / ${q.length}`;
  els.flashcardStage.innerHTML = `
    <div class="fc-card">
      <div class="card-meta-left">
        <span class="ev-pill ${evidenceClass(cur.art.evidence_level)}">${escapeHtml(shortEvidenceLabel(cur.art.evidence_level))}</span>
        <span class="cat-label">${escapeHtml(cur.art.category)} · ${escapeHtml(cur.art.journal)}</span>
      </div>
      <div class="fc-question">${escapeHtml(cur.q)}</div>
      ${
        state.flashcardRevealed
          ? `<div class="fc-answer"><strong>Kanıta Dayalı Yanıt:</strong><br/>${highlightClinicalNumbers(cur.a)}</div>
             <div class="fc-ratings">
               <button class="fc-rate-btn" data-fc-days="0">Tekrar<small>&lt;1 dk</small></button>
               <button class="fc-rate-btn" data-fc-days="1">Zor<small>1 gün</small></button>
               <button class="fc-rate-btn" data-fc-days="3">İyi<small>3 gün</small></button>
               <button class="fc-rate-btn" data-fc-days="7">Kolay<small>7 gün</small></button>
             </div>`
          : `<button class="btn-primary btn-compact" id="revealFcBtn">Yanıtı Göster</button>`
      }
    </div>`;
  document.getElementById("revealFcBtn")?.addEventListener("click", () => { state.flashcardRevealed = true; renderFlashcard(); });
  els.flashcardStage.querySelectorAll("[data-fc-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const days = Number(btn.dataset.fcDays || 0);
      if (days === 0) state.flashcardQueue.push(cur);
      else {
        state.flashcardProgress[cur.art.id] = { due: Date.now() + days * 86400000, interval: days };
        saveJson(STORAGE_KEYS.flashcardState, state.flashcardProgress);
        recordHabit("card");
      }
      state.flashcardIndex += 1;
      state.flashcardRevealed = false;
      renderFlashcard();
    });
  });
}

// ==================== FİLTRELEME & 3 KATMANLI SADE KARTLAR ====================

function renderSubTagPicker() {
  const counts = {};
  state.allArticles.forEach((a) => (a.tags || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
  els.subTagPicker.innerHTML = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 14)
    .map(([t, c]) => `<button type="button" class="cat-chip ${state.subTag === t ? "active" : ""}" data-subtag="${escapeHtml(t)}">#${escapeHtml(t)} (${c})</button>`)
    .join("");
}

function updateActiveFilterIndicators() {
  const chips = [];
  if (state.dateRange !== "all") chips.push({ key: "dateRange", label: `Son ${state.dateRange} Gün` });
  if (state.evidenceLevel !== "Tümü") chips.push({ key: "evidenceLevel", label: state.evidenceLevel });
  if (state.source !== "Tümü") chips.push({ key: "source", label: state.source });
  if (state.subTag) chips.push({ key: "subTag", label: `#${state.subTag}` });
  els.activeFilterDot?.classList.toggle("hidden", chips.length === 0);
  els.activeFilterChips.innerHTML = chips.map((c) => `<button class="filter-tag" data-clear="${c.key}">${escapeHtml(c.label)} ×</button>`).join("");
}

function applyFiltersAndRender(resetPage = true) {
  if (resetPage) state.visibleCount = PAGE_SIZE;
  updateActiveFilterIndicators();
  updateSavedBadges();
  if (state.activeView === "folders") renderFolderChips();

  let items = [...state.allArticles];
  if (state.activeView === "folders") {
    items = items.filter((a) => {
      const f = getFoldersForArticle(a.id);
      return state.activeFolder === "Tümü" ? f.length > 0 : f.includes(state.activeFolder);
    });
  }
  if (state.segment === "week") items = items.filter((a) => (a.published_date || "") >= getCutoffIso(7));
  if (state.category !== "Tümü") items = items.filter((a) => a.category === state.category);
  if (state.dateRange !== "all") items = items.filter((a) => (a.published_date || "") >= getCutoffIso(state.dateRange));
  if (state.evidenceLevel !== "Tümü") {
    const needle = state.evidenceLevel.toLowerCase();
    items = items.filter((a) => (a.evidence_level || "").toLowerCase().includes(needle));
  }
  if (state.source !== "Tümü") items = items.filter((a) => a.source === state.source);
  if (state.subTag) items = items.filter((a) => (a.tags || []).includes(state.subTag));
  if (state.query.trim()) {
    const q = state.query.trim().toLowerCase();
    items = items.filter((a) =>
      [a.title_tr, a.title, a.journal, a.population, a.intervention, a.key_finding, a.clinical_takeaway, (a.tags || []).join(" "), state.notes[a.id] || ""].join(" ").toLowerCase().includes(q)
    );
  }

  items.sort((a, b) => {
    if (state.segment === "value") {
      return (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7)) || (Number(b.importance_score || 7) - Number(a.importance_score || 7)) || String(b.published_date || "").localeCompare(String(a.published_date || ""));
    }
    return String(b.published_date || "").localeCompare(String(a.published_date || "")) || (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7));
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
        ? `<div class="empty-state"><h3>Bu klasörde henüz kayıtlı çalışma yok</h3><p>Herhangi bir çalışma kartındaki yer imi simgesine dokunarak kaydedebilirsiniz.</p><button class="btn-primary btn-compact" id="backToExploreBtn">Keşfet Akışına Dön</button></div>`
        : `<div class="empty-state"><h3>Seçili filtrelere uygun çalışma bulunamadı</h3><p>Arama kelimesini değiştirebilir veya filtreleri temizleyebilirsiniz.</p><button class="btn-outline btn-compact" id="resetEmptyBtn">Filtreleri Temizle</button></div>`;
    document.getElementById("backToExploreBtn")?.addEventListener("click", () => switchView("explore"));
    document.getElementById("resetEmptyBtn")?.addEventListener("click", resetAllFilters);
    return;
  }

  // 3 Saniyelik Kart Hiyerarşisi: 1. Meta Satırı, 2. Sade 2-Satır Başlık, 3. Tek Cümle Klinik Çıkarım
  els.articlesContainer.innerHTML = visible
    .map((art) => {
      const isSaved = getFoldersForArticle(art.id).length > 0;
      const fresh = isRecentStudy(art.published_date);
      const shortTakeaway = art.clinical_takeaway || art.key_finding || "";
      return `
        <article class="study-card" data-id="${escapeHtml(art.id)}">
          <div class="card-meta-top">
            <div class="card-meta-left">
              <span class="ev-pill ${evidenceClass(art.evidence_level)}">${escapeHtml(shortEvidenceLabel(art.evidence_level))}</span>
              <span class="cat-label">${escapeHtml(art.category)}</span>
            </div>
            <div class="card-meta-right">
              <span class="date-label ${fresh ? "is-fresh" : ""}">${escapeHtml(formatDateShort(art.published_date))}</span>
              <button class="save-icon-btn ${isSaved ? "saved" : ""}" data-action="save-folder" aria-label="Klasöre kaydet" title="Klasöre kaydet">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </button>
            </div>
          </div>

          <h3 class="study-title">${escapeHtml(art.title_tr || art.title)}</h3>

          <div class="card-takeaway-pill">${highlightClinicalNumbers(shortTakeaway)}</div>

          <div class="card-compact-foot">
            <div class="card-foot-badges">
              <span>${escapeHtml(art.journal)}</span>
              ${
                art.audio_url
                  ? `<button class="audio-ready-chip" data-action="quick-listen">Dinle (MP3)</button>`
                  : ""
              }
            </div>
            <span class="read-cue">Özeti Oku →</span>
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

function buildDigestText(limit) {
  const top = [...state.allArticles]
    .sort((a, b) => (Number(b.client_relevance_score || 7) - Number(a.client_relevance_score || 7)) || String(b.published_date || "").localeCompare(String(a.published_date || "")))
    .slice(0, limit);
  const now = new Date();
  const dateLabel = `${now.getDate()} ${TURKISH_MONTHS_FULL[now.getMonth()]} ${now.getFullYear()}`;
  const header = `*Günlük Kanıta Dayalı Beslenme Bülteni*\n${state.meta.recipient_name || "Dyt. Aydan Bilgin"} · ${dateLabel}\n────────────────────\n\n`;
  const body = top.map((a, i) => `${i + 1}. *${a.title_tr || a.title}*\n${a.evidence_level} · ${a.journal}\nBulgu: ${a.key_finding}\nPratik Not: ${a.clinical_takeaway}\n${a.url || ""}`).join("\n\n");
  return header + body + "\n\n────────────────────\nBilgilendirme amaçlıdır; bireysel tıbbi tanı veya tedavi yerine geçmez.";
}

async function shareOrCopy(title, text) {
  if (navigator.share) {
    try { await navigator.share({ title, text }); return; } catch (err) { if (err && err.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); showToast("Panoya kopyalandı — WhatsApp'a yapıştırabilirsiniz."); } catch { showToast("Kopyalama başarısız oldu.", true); }
}

function focusDeepLinkedArticle() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#calisma=")) return;
  const targetId = decodeURIComponent(hash.slice("#calisma=".length));
  const art = state.allArticles.find((a) => a.id === targetId);
  if (art) openReaderView(art);
}
window.addEventListener("hashchange", focusDeepLinkedArticle);

// ==================== VERİ YÜKLEME ====================

async function loadSynthesis() {
  try {
    const res = await fetch(`./data/yearly_synthesis.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("No synthesis");
    state.synthesis = await res.json();
    saveJson(STORAGE_KEYS.offlineSynthesis, state.synthesis);
  } catch {
    state.synthesis = loadJson(STORAGE_KEYS.offlineSynthesis, null);
  }
  renderYearlyOverview();
}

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
  await loadSynthesis();
  renderHeaderMeta();
  renderSubTagPicker();
  renderWeeklyHabits();
  applyFiltersAndRender();
}

async function loadFromLocalApi(showSuccessToast = false) {
  const [statsRes, artsRes] = await Promise.all([fetch("/api/stats"), fetch("/api/articles?ai_only=true&limit=300")]);
  const stats = await statsRes.json();
  const arts = await artsRes.json();
  state.meta = { recipient_name: stats.recipient_name, updated_at: stats.last_scan?.scanned_at || "", repo_url: "https://github.com/yagib98/PubMed_Diet" };
  state.allArticles = arts.articles || [];
  await loadSynthesis();
  renderHeaderMeta();
  renderSubTagPicker();
  renderWeeklyHabits();
  applyFiltersAndRender();
  if (showSuccessToast) showToast("Veriler güncellendi.");
}

async function triggerRefresh() {
  if (state.staticMode) { showToast("Güncellemeler kontrol ediliyor..."); await loadStaticArchive(true); return; }
  showToast("Kaynaklar canlı taranıyor...");
  try {
    const res = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days_back: 7, max_ai_articles: 12, run_ai: true }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Tarama başarısız.");
    await loadFromLocalApi(false);
    showToast(`Tamamlandı: ${data.new_added} yeni çalışma.`);
  } catch (err) { showToast(err.message || "Tarama başarısız.", true); }
}

function resetAllFilters() {
  state.category = "Tümü"; state.dateRange = "all"; state.evidenceLevel = "Tümü"; state.source = "Tümü"; state.subTag = ""; state.query = ""; state.segment = "value";
  els.searchInput.value = ""; els.clearSearchBtn.classList.add("hidden"); els.dateRangeFilter.value = "all"; els.evidenceFilter.value = "Tümü"; els.sourceFilter.value = "Tümü";
  document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.segment === "value"));
  els.categoryPills.querySelectorAll(".cat-chip").forEach((c) => c.classList.toggle("active", c.dataset.category === "Tümü"));
  renderSubTagPicker();
  applyFiltersAndRender();
}

function closeSheet(id) { document.getElementById(id)?.classList.add("hidden"); }
function openFolderAssignModal(art) {
  state.assignArticleId = art.id;
  els.folderAssignArticleTitle.textContent = art.title_tr || art.title;
  renderFolderAssignList();
  els.folderAssignModal.classList.remove("hidden");
}
function renderFolderAssignList() {
  const assigned = new Set(getFoldersForArticle(state.assignArticleId));
  els.folderAssignList.innerHTML = state.folders
    .map((f) => `<button type="button" class="folder-check-row ${assigned.has(f) ? "checked" : ""}" data-assign-folder="${escapeHtml(f)}"><span>${escapeHtml(f)}</span><span>${assigned.has(f) ? "Kayıtlı" : "+ Ekle"}</span></button>`)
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
document.querySelectorAll("[data-set-theme]").forEach((btn) => btn.addEventListener("click", () => applyTheme(btn.dataset.setTheme)));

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

// Top 10 ve 8 Konu Dosyası tıklama
els.top10Strip.addEventListener("click", (e) => {
  const card = e.target.closest("[data-open-study]");
  if (!card) return;
  const art = state.allArticles.find((a) => a.id === card.dataset.openStudy);
  if (art) openReaderView(art);
});

els.topicsGrid.addEventListener("click", (e) => {
  const tile = e.target.closest("[data-open-topic]");
  if (tile) openTopicModal(tile.dataset.openTopic);
});

els.topicModalBody.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-topic-open-article]");
  if (!btn) return;
  const art = state.allArticles.find((a) => a.id === btn.dataset.topicOpenArticle);
  if (art) { els.topicModal.classList.add("hidden"); openReaderView(art); }
});

els.topicCloseBtn.addEventListener("click", () => els.topicModal.classList.add("hidden"));
els.topicPlayAudioBtn.addEventListener("click", () => {
  if (state.activeTopic?.audio_url) {
    startAudioPlaylist([{ title: state.activeTopic.title, subtitle: "1 Yıllık Konu Sentezi", audioUrl: state.activeTopic.audio_url }], 0);
  }
});

// Reader View Kontrolleri
els.readerCloseBtn.addEventListener("click", () => els.readerModal.classList.add("hidden"));
els.readerFontDown.addEventListener("click", () => applyReaderFontSize(state.readerFontIdx - 1));
els.readerFontUp.addEventListener("click", () => applyReaderFontSize(state.readerFontIdx + 1));

// Haftalık Stüdyo MP3 Oynat (Bölüm atlamalı Top 5)
els.playBriefingBtn.addEventListener("click", () => {
  const syn = state.synthesis;
  const chapters = (syn?.weekly_chapters || []).filter((c) => c.audio_url);
  if (syn?.weekly_audio_url) {
    const playlist = [
      { title: "Haftalık 3 Dakikalık Poliklinik Özeti (Top 5)", subtitle: "Haftalık Bülten", audioUrl: syn.weekly_audio_url },
      ...chapters.map((c) => ({ title: c.title_tr, subtitle: c.category, audioUrl: c.audio_url })),
    ];
    startAudioPlaylist(playlist, 0);
    return;
  }
  const topWithMp3 = state.allArticles.filter((a) => a.audio_url).slice(0, 5);
  startAudioPlaylist(
    topWithMp3.map((a) => ({ title: a.title_tr || a.title, subtitle: a.category, audioUrl: a.audio_url })),
    0
  );
});

// Mini Oynatıcı Kontrolleri
els.audioPlayPauseBtn.addEventListener("click", () => {
  if (state.usingSpeechFallback && "speechSynthesis" in window) {
    if (window.speechSynthesis.paused) { window.speechSynthesis.resume(); syncPlayPauseIcon(true); }
    else { window.speechSynthesis.pause(); syncPlayPauseIcon(false); }
    return;
  }
  if (els.nativeAudio.paused) els.nativeAudio.play().catch(() => {});
  else els.nativeAudio.pause();
});
els.audioBack15Btn.addEventListener("click", () => { if (!state.usingSpeechFallback) els.nativeAudio.currentTime = Math.max(0, (els.nativeAudio.currentTime || 0) - 15); });
els.audioFwd15Btn.addEventListener("click", () => { if (!state.usingSpeechFallback && els.nativeAudio.duration) els.nativeAudio.currentTime = Math.min(els.nativeAudio.duration, (els.nativeAudio.currentTime || 0) + 15); });
els.audioNextBtn.addEventListener("click", playNextAudioChapter);
els.audioRateBtn.addEventListener("click", () => {
  state.audioRateIdx = (state.audioRateIdx + 1) % AUDIO_RATES.length;
  const r = AUDIO_RATES[state.audioRateIdx];
  els.audioRateBtn.textContent = `${r}x`;
  if (!state.usingSpeechFallback) els.nativeAudio.playbackRate = r;
});
els.audioCloseBtn.addEventListener("click", stopAudioPlayer);

// Çalışma Kartları tıklama (Kart -> Reader View, Yıldız -> Klasör, Dinle -> MP3)
els.articlesContainer.addEventListener("click", (e) => {
  const card = e.target.closest(".study-card");
  if (!card) return;
  const art = state.filteredArticles.find((a) => a.id === card.dataset.id);
  if (!art) return;

  const actionEl = e.target.closest("[data-action]");
  if (actionEl) {
    e.stopPropagation();
    const act = actionEl.dataset.action;
    if (act === "save-folder") openFolderAssignModal(art);
    else if (act === "quick-listen") {
      startAudioPlaylist([{ title: art.title_tr || art.title, subtitle: art.category, audioUrl: art.audio_url || "" }], 0);
    }
    return;
  }
  openReaderView(art);
});

els.refreshCloudBtn.addEventListener("click", triggerRefresh);
els.liveScanBtn.addEventListener("click", triggerRefresh);
els.folderChips.addEventListener("click", (e) => { const c = e.target.closest(".cat-chip"); if (c) { state.activeFolder = c.dataset.folder; applyFiltersAndRender(); } });
els.createFolderBtn.addEventListener("click", () => { const n = window.prompt("Yeni klasör adı:"); if (n && addNewFolder(n)) { state.activeFolder = n.trim(); applyFiltersAndRender(); showToast(`"${n.trim()}" klasörü oluşturuldu.`); } });
els.folderAssignList.addEventListener("click", (e) => {
  const r = e.target.closest("[data-assign-folder]");
  if (!r || !state.assignArticleId) return;
  toggleArticleInFolder(state.assignArticleId, r.dataset.assignFolder);
  renderFolderAssignList();
  applyFiltersAndRender(false);
});
els.addFolderConfirmBtn.addEventListener("click", () => {
  const n = addNewFolder(els.newFolderInput.value);
  if (!n) return;
  els.newFolderInput.value = "";
  if (state.assignArticleId) { toggleArticleInFolder(state.assignArticleId, n); renderFolderAssignList(); applyFiltersAndRender(false); }
  showToast(`"${n}" klasörü eklendi.`);
});

let searchTimer = null;
els.searchInput.addEventListener("input", () => {
  els.clearSearchBtn.classList.toggle("hidden", !els.searchInput.value);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.query = els.searchInput.value; applyFiltersAndRender(); }, 180);
});
els.clearSearchBtn.addEventListener("click", () => { els.searchInput.value = ""; els.clearSearchBtn.classList.add("hidden"); state.query = ""; applyFiltersAndRender(); });

els.filterSheetBtn.addEventListener("click", () => { renderSubTagPicker(); els.filterSheet.classList.remove("hidden"); });
els.dateRangeFilter.addEventListener("change", () => { state.dateRange = els.dateRangeFilter.value; applyFiltersAndRender(); });
els.evidenceFilter.addEventListener("change", () => { state.evidenceLevel = els.evidenceFilter.value; applyFiltersAndRender(); });
els.sourceFilter.addEventListener("change", () => { state.source = els.sourceFilter.value; applyFiltersAndRender(); });
els.subTagPicker.addEventListener("click", (e) => { const c = e.target.closest("[data-subtag]"); if (c) { state.subTag = state.subTag === c.dataset.subtag ? "" : c.dataset.subtag; renderSubTagPicker(); applyFiltersAndRender(); } });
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

els.askForm.addEventListener("submit", (e) => { e.preventDefault(); handleClinicalAsk(els.askInput.value); });
els.askSuggestions.addEventListener("click", (e) => { const b = e.target.closest(".suggest-chip"); if (b) { els.askInput.value = b.textContent; handleClinicalAsk(b.textContent); } });

els.copyApaBtn.addEventListener("click", async () => { await navigator.clipboard.writeText(els.citationApaText.textContent); showToast("APA 7 kaynakçası kopyalandı."); });
els.copyVancouverBtn.addEventListener("click", async () => { await navigator.clipboard.writeText(els.citationVancouverText.textContent); showToast("Vancouver kaynakçası kopyalandı."); });
els.desktopDigestBtn.addEventListener("click", () => { els.digestModal.classList.remove("hidden"); els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5)); });
els.digestLimit.addEventListener("change", () => { els.digestPreviewText.textContent = buildDigestText(Number(els.digestLimit.value || 5)); });
els.shareDigestBtn.addEventListener("click", () => shareOrCopy("Günlük Beslenme Bülteni", els.digestPreviewText.textContent));

els.installAppBtn.addEventListener("click", handleInstallClick);
els.openInstallFromSettings.addEventListener("click", () => { closeSheet("settingsModal"); handleInstallClick(); });
els.themeToggleBtn.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  const next = cur === "light" ? "sepia" : cur === "sepia" ? "dark" : "light";
  applyTheme(next);
  showToast(next === "sepia" ? "Sepya okuma modu" : next === "dark" ? "Koyu okuma modu" : "Açık tema");
});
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
    els.geminiKeyHint.textContent = k ? `Bu cihazda kayıtlı anahtar aktif (...${k.slice(-5)}).` : "İsteğe bağlı: Canlı Klinik Sor sentezi için ücretsiz Gemini anahtarınızı kaydedin.";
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
  applyReaderFontSize(loadJson(STORAGE_KEYS.fontSize, 1));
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
