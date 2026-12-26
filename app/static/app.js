const API = "";

function getSid() {
    return [...crypto.getRandomValues(new Uint8Array(16))]
        .map(b => b.toString(16).padStart(2, "0")).join("");
}


const SID = getSid();
const headers = {"X-Session-Id": SID};

let rows = [];
let urlTitles = {};
let themes = null;
let selectedEdition = null;
let searchQuery = "";
let themesLoading = false;

async function apiGet(path) {
    const r = await fetch(API + path, {headers});
    if (!r.ok) {
        let detail = r.statusText;
        try {
            detail = (await r.json()).detail || detail;
        } catch {
        }
        throw new Error(`${r.status}: ${detail}`);
    }
    return r.json();
}

async function loadEditions() {
    const j = await apiGet("/api/v1/editions");
    rows = j.rows || [];
}

async function loadUrlTitles() {
    const j = await apiGet("/api/v1/url_titles");
    urlTitles = {};
    for (const x of j.rows || []) urlTitles[x.url] = x.title;
}

async function loadThemes() {
    const box = document.getElementById("themesBox");
    if (!rows.length) {
        // box.innerHTML = '<div class="empty">Загрузите файл со скачиваниями — темы появятся после анализа.</div>';
        box.innerHTML = '<div class="empty"><span class="spinner"></span> Получаю темы…</div>';

        themes = null;
        return;
    }
    box.innerHTML = '<div class="empty"><span class="spinner"></span> LLM анализирует темы…</div>';
    themesLoading = true;
    try {
        const j = await apiGet("/api/v1/themes");
        themes = j.themes || [];
        renderThemes();
    } catch (e) {
        box.innerHTML = `<div class="empty">Не удалось получить темы: ${escapeHtml(e.message)}</div>`;
    } finally {
        themesLoading = false;
    }
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function renderKpis() {
    const totalDownload = rows.reduce((s, x) => s + (x["Количество скачиваний"] || 0), 0);
    const totalLinks = rows.reduce((s, x) => s + (x["URL страницы файла"]?.length || 0), 0);
    const top = rows.length ? rows[0]["Издание"] : "—";
    const kpis = [
        [rows.length.toLocaleString("ru-RU"), "изданий"],
        [totalDownload.toLocaleString("ru-RU"), "скачиваний"],
        [totalLinks.toLocaleString("ru-RU"), "уникальных ссылок"],
        [top, "лидер по скачиваниям"],
    ];
    document.getElementById("kpis").innerHTML = kpis
        .map(([v, l]) => `<div class="kpi"><div class="v">${escapeHtml(v)}</div><div class="l">${l}</div></div>`)
        .join("");
}

function renderEditions() {
    const tbody = document.querySelector("#editionsTable tbody");
    const q = searchQuery.toLowerCase();
    const filtered = q
        ? rows.filter(x => String(x["Издание"]).toLowerCase().includes(q))
        : rows;
    const max = rows.length ? Math.max(...rows.map(x => x["Количество скачиваний"] || 0)) : 1;

    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="3" class="empty">Данных пока нет. Нажмите «Загрузить файл» в правом верхнем углу и добавьте Excel со скачиваниями.</td></tr>';
        document.getElementById("editionsCaption").textContent = "";
        return;
    }

    // если выбранное издание не входит в отфильтрованный список — сбрасываем на первый
    if (!selectedEdition || !filtered.some(x => x["Издание"] === selectedEdition)) {
        selectedEdition = filtered[0]["Издание"];
    }

    tbody.innerHTML = filtered.map(x => {
        const name = escapeHtml(x["Издание"]);
        const cnt = x["Количество скачиваний"] || 0;
        const pct = max ? Math.round(cnt / max * 100) : 0;
        const isSel = x["Издание"] === selectedEdition;
        return `<tr class="clickable ${isSel ? "selected" : ""}" data-edition="${escapeHtml(x["Издание"])}">
      <td><input type="checkbox" ${isSel ? "checked" : ""}></td>
      <td>${name}</td>
      <td>
        <div style="display:flex; align-items:center; gap:.6rem;">
          <div class="bar-red" style="flex:1"><i style="width:${pct}%"></i></div>
          <span style="font-size:.78rem;color:var(--muted);min-width:2.5em;text-align:right">${cnt}</span>
        </div>
      </td>
    </tr>`;
    }).join("");

    document.getElementById("editionsCaption").textContent =
        `Показано ${filtered.length} из ${rows.length} · клик по строке открывает ссылки издания`;

    tbody.querySelectorAll("tr.clickable").forEach(tr => {
        tr.addEventListener("click", e => {
            // клик по чекбоксу обрабатываем отдельно, чтобы не срабатывало дважды
            if (e.target.type === "checkbox") return;
            selectedEdition = tr.dataset.edition;
            renderEditions();
            renderLinks();
        });
        const cb = tr.querySelector('input[type="checkbox"]');
        if (cb) {
            cb.addEventListener("change", () => {
                selectedEdition = tr.dataset.edition;
                renderEditions();
                renderLinks();
            });
        }
    });
}


function shortLink(url) {
    try {
        const u = new URL(url);
        return u.hostname.replace(/^www\./, "");
    } catch {
        return url;
    }
}

function renderLinks() {
    const title = document.getElementById("linksTitle");
    const tbody = document.querySelector("#linksTable tbody");
    if (!selectedEdition) {
        title.innerHTML = "";
        tbody.innerHTML = '<tr><td colspan="2" class="empty">Ничего не найдено — измените запрос.</td></tr>';
        return;
    }
    const row = rows.find(x => x["Издание"] === selectedEdition);
    const urls = row?.["URL страницы файла"] || [];
    title.innerHTML = `${escapeHtml(selectedEdition)}<small>${urls.length} ссылок</small>`;
    if (!urls.length) {
        tbody.innerHTML = '<tr><td colspan="2" class="empty">У этого издания нет ссылок.</td></tr>';
        return;
    }
    tbody.innerHTML = urls.map(u => {
        const t = urlTitles[u] || "—";
        return `<tr>
      <td title="${escapeHtml(t)}">${escapeHtml(t)}</td>
      <td><a href="${escapeHtml(u)}" target="_blank" rel="noopener"
             title="${escapeHtml(u)}">${escapeHtml(shortLink(u))}</a></td>
    </tr>`;
    }).join("");
}


function renderThemes() {
    const box = document.getElementById("themesBox");
    if (!themes || !themes.length) {
        box.innerHTML = '<div class="empty">Темы пока не определены.</div>';
        return;
    }
    const sorted = [...themes].sort((a, b) => (b.matched_count || 0) - (a.matched_count || 0));
    const peak = Math.max(...sorted.map(t => t.matched_count || 0), 1);
    box.innerHTML = sorted.map(t => `
    <div class="theme">
      <span class="n">${escapeHtml(t.name)}</span>
      <span class="c">${t.matched_count || 0}</span>
      <div class="bar"><i style="width:${Math.round((t.matched_count || 0) / peak * 100)}%"></i></div>
    </div>`).join("");

    const stamp = sorted[0].computed_at || "время неизвестно";
    box.insertAdjacentHTML("beforeend",
        `<div class="empty">Рассчитано: ${escapeHtml(stamp)}</div>`);
}

function openModal() {
    document.getElementById("modalBg").classList.add("open");
}

function closeModal() {
    document.getElementById("modalBg").classList.remove("open");
}

async function uploadFiles(files) {
    const done = [], failed = [];
    for (const f of files) {
        const fd = new FormData();
        fd.append("file", f, f.name);
        try {
            const r = await fetch(API + "/api/v1/upload", {method: "POST", headers, body: fd});
            if (r.ok) {
                const j = await r.json();
                done.push(`${f.name} — ${j.rows} строк` + (j.replaced ? " (заменён)" : ""));
            } else {
                let d = r.statusText;
                try {
                    d = (await r.json()).detail || d;
                } catch {
                }
                failed.push(`${f.name}: ${d}`);
            }
        } catch (e) {
            failed.push(`${f.name}: API недоступен`);
        }
    }
    return {done, failed};
}

async function refreshAll() {
    await loadEditions();
    await loadUrlTitles();
    renderKpis();
    renderEditions();
    renderLinks();
    loadThemes();
}

document.getElementById("uploadBtn").addEventListener("click", openModal);
document.getElementById("modalClose").addEventListener("click", closeModal);
document.getElementById("modalBg").addEventListener("click", e => {
    if (e.target.id === "modalBg") closeModal();
});
document.getElementById("fileInput").addEventListener("change", e => {
    const files = e.target.files;
    const label = document.getElementById("fileLabel");
    if (!files.length) {
        label.textContent = "200MB per file • XLSX";
        document.getElementById("uploadConfirm").disabled = true;
        return;
    }
    label.textContent = files.length === 1
        ? files[0].name
        : `${files.length} файлов выбрано`;
    document.getElementById("uploadConfirm").disabled = false;
});
document.getElementById("uploadConfirm").addEventListener("click", async () => {
    const files = document.getElementById("fileInput").files;
    if (!files.length) return;
    document.getElementById("uploadConfirm").disabled = true;
    const {done, failed} = await uploadFiles(files);
    if (done.length) {
        closeModal();
        document.getElementById("fileInput").value = "";
        await refreshAll();
    }
    if (failed.length) alert("Не загружено:\n" + failed.join("\n"));
    document.getElementById("uploadConfirm").disabled = false;
});
document.getElementById("clearBtn").addEventListener("click", async () => {
    await fetch(API + "/api/v1/session", {method: "DELETE", headers});
    closeModal();
    await refreshAll();
});
document.getElementById("search").addEventListener("input", e => {
    searchQuery = e.target.value;
    renderEditions();
});
document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        const t = tab.dataset.tab;
        document.getElementById("tabLinks").style.display = t === "links" ? "" : "none";
        document.getElementById("tabThemes").style.display = t === "themes" ? "" : "none";
        if (t === "themes" && themes === null && !themesLoading) loadThemes();
    });
});

refreshAll().catch(e => {
    document.getElementById("kpis").innerHTML =
        `<div class="empty">API недоступен: ${escapeHtml(e.message)}</div>`;
});

window.addEventListener("pagehide", () => {
    fetch(API + "/api/v1/session", {method: "DELETE", headers, keepalive: true});
});
