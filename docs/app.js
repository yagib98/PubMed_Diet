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

const state = {
  staticMode: false,
  staticAllArticles: [],
  staticMeta: null,
  category: "Tümü",
  evidenceLevel: "Tümü",
  source: "Tümü",
  sortBy: "newest",
  query: "",
  bookmarkedOnly: false,
  showUntranslated: false,
  articles: [],
  geminiConfigured: false,
  totalArticles: 0,
  aiSummarizedCount: 0,
  expandedOriginals: new Set(),
  openNotes: new Set(),
  deferredInstallPrompt: null,
};

const els = {
  recipientTitle: document.getElementById("recipientTitle"),
  statTotal: document.getElementById("statTotal"),
  statSources: document.getElementById("statSources"),
  statAi: document.getElementById("statAi"),
  statGeminiStatus: document.getElementById("statGeminiStatus"),
  statBookmarked: document.getElementById("statBookmarked"),
  statLastScan: document.getElementById("statLastScan"),
  geminiBanner: document.getElementById("geminiBanner"),
  articlesContainer: document.getElementById("articlesContainer"),
  resultsCount: document.getElementById("resultsCount"),
  searchInput: document.getElementById("searchInput"),
  evidenceFilter: document.getElementById("evidenceFilter"),
  sourceFilter: document.getElementById("sourceFilter"),
  sortFilter: document.getElementById("sortFilter"),
  categoryPills: document.getElementById("categoryPills"),
  bookmarkToggle: document.getElementById("bookmarkToggle"),
  showUntranslatedToggle: document.getElementById("showUntranslatedToggle"),
  daysBackSelect: document.getElementById("daysBackSelect"),
  liveScanGroup: document.getElementById("liveScanGroup"),
  scanBtn: document.getElementById("scanBtn"),
  translateMoreBtn: document.getElementById("translateMoreBtn"),
  installAppBtn: document.getElementById("installAppBtn"),
  digestBtn: document.getElementById("digestBtn"),
  settingsBtn: document.getElementById("settingsBtn"),
  bannerSettingsBtn: document.getElementById("bannerSettingsBtn"),
  digestModal: document.getElementById("digestModal"),
  digestLimit: document.getElementById("digestLimit"),
  digestPreviewText: document.getElementById("digestPreviewText"),
  copyDigestBtn: document.getElementById("copyDigestBtn"),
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

// PWA Service Worker & Native Install Prompt
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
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
    // ignore quota errors
  }
}

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle("toast-error", isError);
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 4200);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTr(dateStr) {
  if (!dateStr) return "";
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  const formatted = `${day} ${TURKISH_MONTHS[monthIdx]} ${year}`;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (dateStr > todayIso) {
    return `${TURKISH_MONTHS[monthIdx]} ${year} Sayısı (Erken Çevrimiçi)`;
  }
  return formatted;
}

function formatDateTimeTr(isoStr) {
  if (!isoStr) return "Henüz yapılmadı";
  try {
    const dt = new Date(isoStr);
    return dt.toLocaleString("tr-TR", {
      day: "2-digit",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

function evidenceBadgeClass(level) {
  const l = (level || "").toLowerCase();
  if (l.includes("kılavuz") || l.includes("guideline")) return "badge-evidence-guideline";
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

function updateStatsUI(data) {
  state.geminiConfigured = Boolean(data.gemini_configured);
  state.totalArticles = Number(data.total_articles || 0);
  state.aiSummarizedCount = Number(data.ai_summarized_count || 0);

  els.recipientTitle.textContent = data.recipient_name || "Dyt. Aydan Bilgin";
  els.statTotal.textContent = state.totalArticles;
  els.statAi.textContent = state.aiSummarizedCount;
  els.statBookmarked.textContent = data.bookmarked_count ?? 0;

  const src = data.by_source || {};
  const parts = ["PubMed", "ScienceDirect", "Europe PMC"].map(
    (name) => `${name}: ${src[name] || 0}`
  );
  els.statSources.textContent = parts.join(" • ");

  if (state.staticMode) {
    els.statGeminiStatus.textContent = "Otomatik günlük bulut güncellemesi";
    els.geminiBanner.classList.add("hidden");
    els.liveScanGroup.classList.add("hidden");
    els.settingsBtn.classList.add("hidden");
    els.translateMoreBtn.classList.add("hidden");
    els.showUntranslatedToggle.classList.add("hidden");
  } else {
    els.statGeminiStatus.textContent = data.gemini_configured
      ? "Türkçe özetleme aktif"
      : "Anahtar bekleniyor";
    els.geminiBanner.classList.toggle("hidden", data.gemini_configured);

    const untranslatedCount = Math.max(0, state.totalArticles - state.aiSummarizedCount);
    if (state.geminiConfigured && untranslatedCount > 0) {
      els.translateMoreBtn.classList.remove("hidden");
      els.translateMoreBtn.textContent = `✨ Türkçeleştir (+${Math.min(15, untranslatedCount)} / ${untranslatedCount} bekliyor)`;
    } else {
      els.translateMoreBtn.classList.add("hidden");
    }
  }

  els.statLastScan.textContent = data.last_scan
    ? formatDateTimeTr(data.last_scan.scanned_at)
    : "Henüz yapılmadı";
}

function computeStaticStats() {
  const bySource = {};
  let bookmarked = 0;
  let aiCount = 0;
  state.staticAllArticles.forEach((a) => {
    bySource[a.source] = (bySource[a.source] || 0) + 1;
    if (a.is_bookmarked) bookmarked += 1;
    if (a.is_ai_summarized) aiCount += 1;
  });
  return {
    recipient_name: state.staticMeta?.recipient_name || "Dyt. Aydan Bilgin",
    total_articles: state.staticMeta?.total_scanned || state.staticAllArticles.length,
    ai_summarized_count: aiCount,
    bookmarked_count: bookmarked,
    by_source: state.staticMeta?.by_source || bySource,
    gemini_configured: true,
    last_scan: state.staticMeta?.updated_at
      ? { scanned_at: state.staticMeta.updated_at }
      : null,
  };
}

async function fetchStats() {
  if (state.staticMode) {
    updateStatsUI(computeStaticStats());
    return;
  }
  const res = await fetch("/api/stats");
  const data = await res.json();
  updateStatsUI(data);
}

async function fetchArticles() {
  if (state.staticMode) {
    let items = [...state.staticAllArticles];
    if (state.category !== "Tümü") {
      items = items.filter((a) => a.category === state.category);
    }
    if (state.evidenceLevel !== "Tümü") {
      const needle = state.evidenceLevel.toLowerCase();
      items = items.filter((a) => (a.evidence_level || "").toLowerCase().includes(needle));
    }
    if (state.source !== "Tümü") {
      items = items.filter((a) => a.source === state.source);
    }
    if (state.bookmarkedOnly) {
      items = items.filter((a) => a.is_bookmarked);
    }
    if (state.query.trim()) {
      const q = state.query.trim().toLowerCase();
      items = items.filter((a) =>
        [a.title_tr, a.title, a.journal, a.key_finding, a.clinical_takeaway, a.user_note]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }
    items.sort((a, b) => {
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
    state.articles = items;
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
  state.articles = data.articles || [];
  renderArticles();
}

function buildSingleWhatsappCard(art) {
  const title = art.title_tr || art.title;
  const summary = art.key_finding || "";
  const note = art.clinical_takeaway || art.user_note || "";
  const lines = [
    `🩺 *${title}*`,
    `🏷️ _${art.category}_ | 🧬 _${art.evidence_level}_`,
    `📰 ${art.journal} (${art.source}) • ${formatDateTr(art.published_date)}`,
  ];
  if (summary) lines.push(`📌 *Özet:* ${summary}`);
  if (note) lines.push(`🩺 *Klinik Not:* ${note}`);
  if (art.url) lines.push(`🔗 ${art.url}`);
  return lines.join("\n");
}

function buildStaticDigestText(limit) {
  const top = state.staticAllArticles.slice(0, limit);
  const recipient = state.staticMeta?.recipient_name || "Dyt. Aydan Bilgin";
  const now = new Date();
  const dateLabel = `${now.getDate()} ${TURKISH_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const header =
    `🩺 *Günlük Kanıta Dayalı Beslenme Bülteni*\n` +
    `👩‍⚕️ ${recipient} • 📅 ${dateLabel}\n` +
    `🔬 *Kaynaklar:* PubMed • ScienceDirect • Europe PMC\n` +
    `────────────────────────\n\n`;
  const body = top
    .map((art, idx) => `*${idx + 1}.* ${buildSingleWhatsappCard(art).replace(/^🩺 /, "")}`)
    .join("\n\n");
  return header + body;
}

function renderArticles() {
  const list = state.articles;
  const onlyTurkish = state.staticMode || (!state.showUntranslated && state.aiSummarizedCount > 0);
  els.resultsCount.textContent = onlyTurkish
    ? `${list.length} Türkçe klinik çalışma gösteriliyor`
    : `${list.length} çalışma listeleniyor`;

  if (!list.length) {
    const isInitialEmpty =
      !state.staticMode &&
      state.totalArticles === 0 &&
      !state.query &&
      state.category === "Tümü" &&
      !state.bookmarkedOnly;

    els.articlesContainer.innerHTML = isInitialEmpty
      ? `
        <div class="empty-state">
          <div style="font-size: 2.2rem;">🔬</div>
          <h3>Güncel Literatür Taramasına Hazırsınız</h3>
          <p>PubMed, ScienceDirect ve Europe PMC üzerindeki son hakemli Meta-Analiz, Sistematik Derleme, Randomize Kontrollü Çalışma ve Klinik Kılavuzları tek tıkla çekip Türkçe özetleyebilirsiniz.</p>
          <button class="btn btn-primary" id="firstScanBtn">↻ İlk Canlı Taramayı Başlat</button>
        </div>
      `
      : `
        <div class="empty-state">
          <div style="font-size: 1.9rem;">🔎</div>
          <h3>Bu filtrelere uygun çalışma bulunamadı</h3>
          <p>Farklı bir uzmanlık alanı seçebilir veya arama filtresini temizleyebilirsiniz.</p>
        </div>
      `;

    const firstScanBtn = document.getElementById("firstScanBtn");
    if (firstScanBtn) {
      firstScanBtn.addEventListener("click", triggerLiveScan);
    }
    return;
  }

  els.articlesContainer.innerHTML = list
    .map((art) => {
      const isTr = Boolean(art.is_ai_summarized && art.title_tr);
      const displayTitle = isTr ? art.title_tr : art.title;
      const authorsText =
        art.authors && art.authors.length ? art.authors.slice(0, 3).join(", ") : "";
      const isOrigOpen = state.expandedOriginals.has(art.id);
      const isNoteOpen = state.openNotes.has(art.id);

      return `
        <article class="article-card ${isTr ? "is-ai" : ""}" data-id="${escapeHtml(art.id)}">
          <div class="card-top">
            <div class="badges">
              <span class="badge ${evidenceBadgeClass(art.evidence_level)}">🧬 ${escapeHtml(art.evidence_level)}</span>
              <span class="badge badge-category">🏷️ ${escapeHtml(art.category)}</span>
              <span class="badge badge-source">${escapeHtml(art.source)}</span>
              <span class="badge badge-score">Kanıt ${Number(art.evidence_score || 0).toFixed(1)}</span>
              ${
                isTr
                  ? '<span class="badge badge-ai">✨ Türkçe Klinik Özet</span>'
                  : '<span class="badge badge-pending">Çeviri Bekliyor</span>'
              }
            </div>
            <button
              class="bookmark-btn ${art.is_bookmarked ? "active" : ""}"
              data-action="bookmark"
              title="${art.is_bookmarked ? "Favorilerden çıkar" : "Klinik arşive kaydet"}"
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
                  Bu çalışma henüz Türkçeye çevrilmedi. Aşağıdaki <strong>✨ Türkçe Özetle</strong> butonuna tıklayarak anında Türkçe klinik özetini oluşturabilirsiniz.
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
                  <textarea class="note-textarea" placeholder="Danışan görüşmeleri veya sunum için kişisel notunuzu yazın...">${escapeHtml(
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
              <button class="btn btn-ghost btn-sm" data-action="open-note">
                📝 ${art.user_note ? "Notu Düzenle" : "Klinik Not Ekle"}
              </button>
              <button class="btn btn-ghost btn-sm" data-action="copy-card">
                📋 WhatsApp Kartı Kopyala
              </button>
              <button class="btn btn-ghost btn-sm" data-action="toggle-original">
                ${isOrigOpen ? "Orijinal Metni Gizle ▲" : "Orijinal Kaynak Metni ▼"}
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
}

async function triggerLiveScan() {
  const daysBack = Number(els.daysBackSelect.value || 5);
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
      if (state.bookmarkedOnly && !nextVal) await fetchArticles();
      else renderArticles();
      showToast(nextVal ? "Bu cihazdaki klinik arşivinize eklendi." : "Favorilerden çıkarıldı.");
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
      if (state.bookmarkedOnly && !nextVal) await fetchArticles();
      else renderArticles();
      showToast(nextVal ? "Klinik arşive (favorilere) eklendi." : "Favorilerden çıkarıldı.");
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
      showToast("Klinik notunuz bu cihaza kaydedildi.");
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

  if (action === "copy-card") {
    const text = buildSingleWhatsappCard(art);
    try {
      await navigator.clipboard.writeText(text);
      showToast("WhatsApp kartı panoya kopyalandı!");
    } catch {
      showToast("Panoya kopyalanamadı.", true);
    }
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
    els.digestPreviewText.textContent = buildStaticDigestText(limit);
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
els.translateMoreBtn.addEventListener("click", triggerBatchTranslate);
els.installAppBtn.addEventListener("click", handleInstallClick);
els.digestBtn.addEventListener("click", openDigestModal);
els.settingsBtn.addEventListener("click", openSettingsModal);
els.bannerSettingsBtn.addEventListener("click", openSettingsModal);
els.articlesContainer.addEventListener("click", handleArticleAction);

els.digestLimit.addEventListener("change", loadDigestPreview);
els.copyDigestBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.digestPreviewText.textContent);
    showToast("Günlük Türkçe bülten panoya kopyalandı!");
  } catch {
    showToast("Kopyalama başarısız.", true);
  }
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
  els.bookmarkToggle.classList.toggle("active", state.bookmarkedOnly);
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
    updateStatsUI(statsData);
    await fetchArticles();
  } catch {
    state.staticMode = true;
    try {
      const res = await fetch(`./data/articles.json?v=${Date.now()}`);
      const payload = await res.json();
      state.staticMeta = payload.meta || {};
      state.staticAllArticles = payload.articles || [];
      applyStaticLocalState();
      updateStatsUI(computeStaticStats());
      await fetchArticles();
    } catch {
      showToast("Makale verisi yüklenemedi. Lütfen internet bağlantınızı kontrol edin.", true);
    }
  }
})();
