// 知行資料室前端
// 所有路徑都是相對路徑（部署在 /s學號/ 反向代理底下也能用）
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const state = {
    member: null,
    classNames: new Map(),   // cid → 分類名稱（給標題用）
    classRows: [],           // 目前分類的物件
    classPage: 1,
    classSort: { key: null, dir: 1 },
    course: { page: 1, sort: { key: null, dir: 1 }, items: [] },
    notes: [],
    noteSort: { key: "created_at", dir: -1 },
    deleting: null,
};
const CLASS_PAGE_SIZE = 50;

// ================= 共用工具 =================

async function request(path, options = {}) {
    const res = await fetch(path, {
        credentials: "same-origin",
        ...options,
        headers: options.body ? { "Content-Type": "application/json" } : {},
    });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!res.ok) {
        const msg = body?.error?.message ?? body?.detail ?? `HTTP ${res.status}`;
        throw Object.assign(new Error(msg), { status: res.status });
    }
    return body;
}

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
}

function message(text, cls = "muted") {
    const box = el("div", `message ${cls}`);
    if (cls === "loading") box.append(el("span", "spinner"));
    box.append(el("span", "", text));
    return box;
}

function toast(text, type = "ok") {
    const t = el("div", `toast toast-${type}`, text);
    $("#toasts").append(t);
    setTimeout(() => t.remove(), 2800);
}

function debounce(fn, ms = 350) {
    let id;
    return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); };
}

function formatDate(v) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? (v ?? "") : d.toLocaleString("zh-TW", { dateStyle: "short", timeStyle: "short" });
}

// ---------- 可排序表格 ----------
// columns: [{ key, label, cls, render(row) }]
function renderTable(container, columns, rows, sort, onSort, onRowClick) {
    const wrap = el("div", "table-wrap");
    const table = el("table", "table");
    const thead = el("thead");
    const htr = el("tr");
    for (const col of columns) {
        const th = el("th", col.cls);
        if (col.sortable === false) {
            th.textContent = col.label;
        } else {
            const btn = el("button", "th-sort");
            btn.type = "button";
            const arrow = sort.key === col.key ? (sort.dir > 0 ? "↑" : "↓") : "↕";
            btn.append(el("span", "", col.label), el("span", `arrow${sort.key === col.key ? " on" : ""}`, arrow));
            btn.addEventListener("click", () => {
                const dir = sort.key === col.key ? -sort.dir : 1;
                onSort({ key: col.key, dir });
            });
            th.append(btn);
        }
        htr.append(th);
    }
    thead.append(htr);

    const tbody = el("tbody");
    for (const row of rows) {
        const tr = el("tr");
        for (const col of columns) {
            const td = el("td", col.cls);
            const value = col.render ? col.render(row) : row[col.key];
            if (value instanceof Node) td.append(value);
            else td.textContent = value ?? "—";
            tr.append(td);
        }
        if (onRowClick) {
            tr.classList.add("clickable");
            tr.addEventListener("click", () => onRowClick(row));
        }
        tbody.append(tr);
    }
    table.append(thead, tbody);
    wrap.append(table);
    container.replaceChildren(wrap);
}

function sortRows(rows, sort) {
    if (!sort.key) return rows;
    return [...rows].sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        if (x == null) return 1;
        if (y == null) return -1;
        const r = typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), "zh-Hant", { numeric: true });
        return r * sort.dir;
    });
}

// 頁碼：第一頁、最後一頁、目前頁前後各 2 頁
function renderPager(container, page, totalPages, go) {
    container.replaceChildren();
    if (totalPages <= 1) return;
    const add = (label, target, opts = {}) => {
        const b = el("button", `page-btn${opts.active ? " active" : ""}`, label);
        b.type = "button";
        b.disabled = Boolean(opts.disabled);
        b.addEventListener("click", () => go(target));
        container.append(b);
    };
    add("‹", page - 1, { disabled: page <= 1 });
    const pages = new Set([1, totalPages]);
    for (let p = page - 2; p <= page + 2; p++) if (p >= 1 && p <= totalPages) pages.add(p);
    let last = 0;
    for (const p of [...pages].sort((a, b) => a - b)) {
        if (p - last > 1) container.append(el("span", "page-gap", "…"));
        add(String(p), p, { active: p === page });
        last = p;
    }
    add("›", page + 1, { disabled: page >= totalPages });
}

// ================= 路由 =================
// #/home、#/class/{cid}、#/courses、#/notes、#/system

function route() {
    const [, name = "home", arg] = location.hash.split("/");
    const views = ["home", "class", "courses", "notes", "system"];
    const view = views.includes(name) ? name : "home";
    views.forEach((v) => $(`#view-${v}`).classList.toggle("hidden", v !== view));

    $$("#top-nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === view));
    $$(".nav-item").forEach((a) => a.classList.toggle("active", view === "class" && a.dataset.cid === arg));
    window.scrollTo(0, 0);

    if (view === "class") {
        if (arg) loadClass(Number(arg));
        else if (state.firstCid) location.replace(`#/class/${state.firstCid}`); // 預設打開第一個分類
    }
    if (view === "courses" && state.course.items.length === 0) loadCourses(1);
    if (view === "notes") loadNotes();
    if (view === "system") loadSystem();
}

// ================= 側欄 =================

function navItem(cid, name, count) {
    const a = el("a", "nav-item");
    a.href = `#/class/${cid}`;
    a.dataset.cid = String(cid);
    a.append(el("span", "nav-dot"), el("span", "nav-text", name));
    if (count !== undefined && count !== null) a.append(el("span", "nav-count", count));
    state.classNames.set(Number(cid), name);
    return a;
}

// 導覽：pcid = 0 的主分類
async function loadRootNav() {
    const box = $("#root-nav");
    try {
        const items = await request("api/root");
        $("#stat-categories").textContent = items.length;
        state.firstCid = items[0]?.cid ?? null;
        box.replaceChildren(...items.map((c) => navItem(c.cid, c.name, c.n)));
        if (items.length === 0) box.replaceChildren(el("p", "nav-hint", "沒有分類"));
        route(); // 標上目前選取的項目
    } catch (e) {
        box.replaceChildren(el("p", "nav-hint error", `載入失敗：${e.message}`));
    }
}

// 我的功能：用會員 ID 查子分類，可以一層一層展開
async function loadMemberNav() {
    const box = $("#member-nav");
    if (!state.member) {
        box.replaceChildren(el("p", "nav-hint", "登入後顯示"));
        return;
    }
    box.replaceChildren(el("p", "nav-hint", "載入中…"));
    try {
        const items = await request(`api/subclass/pcid/${state.member.id}`);
        box.replaceChildren();
        if (items.length === 0) box.append(el("p", "nav-hint", "沒有項目"));
        items.forEach((item) => box.append(treeNode(item)));
    } catch (e) {
        box.replaceChildren(el("p", "nav-hint error", `載入失敗：${e.message}`));
    }
}

// 可展開的選單節點：點一下展開子項目；沒有子項目就直接打開資料表
function treeNode(item, depth = 0) {
    const name = item.name ?? item.child_name ?? `分類 ${item.cid}`;
    state.classNames.set(Number(item.cid), name);

    const wrap = el("div", "tree");
    const head = el("button", "nav-item tree-head");
    head.type = "button";
    head.dataset.cid = String(item.cid);
    head.style.paddingLeft = `${14 + depth * 16}px`;
    head.append(el("span", "nav-dot"), el("span", "nav-text", name));
    if (item.n > 0) head.append(el("span", "nav-count", `(${item.n})`));
    const caret = el("span", "caret", "›");
    head.append(caret);

    const children = el("div", "tree-children hidden");
    let loaded = false;

    head.addEventListener("click", async () => {
        if (!loaded) {
            loaded = true;
            try {
                const subs = await request(`api/subclass/pcid/${item.cid}`);
                if (subs.length === 0) {
                    caret.remove();
                    head.classList.add("leaf");
                } else {
                    subs.forEach((s) => children.append(treeNode(s, depth + 1)));
                }
            } catch {
                caret.remove();
                head.classList.add("leaf");
            }
        }
        if (head.classList.contains("leaf")) {
            location.hash = `#/class/${item.cid}`;
        } else {
            const open = children.classList.toggle("hidden") === false;
            head.classList.toggle("open", open);
        }
    });

    wrap.append(head, children);
    return wrap;
}

// 目錄面板的「公開分類／我的項目」切換
function switchCatalogTab(tab) {
    $$(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    $("#root-nav").classList.toggle("hidden", tab !== "public");
    $("#member-nav").classList.toggle("hidden", tab !== "mine");
}

// ================= 登入 =================

function renderUser() {
    const m = state.member;
    const on = Boolean(m);
    $("#user-name").textContent = on ? (m.name || m.email) : "訪客";
    $("#login-link").classList.toggle("hidden", on);
    $("#logout-button").classList.toggle("hidden", !on);
    $("#new-note").classList.toggle("hidden", !on);

    const av = $("#avatar");
    av.replaceChildren();
    if (on && m.picture) {
        const img = el("img");
        img.src = m.picture;
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        av.append(img);
    } else {
        av.textContent = on ? (m.name || "會")[0] : "訪";
    }
    const h = new Date().getHours();
    $("#greeting").textContent = on
        ? `${h < 11 ? "早安" : h < 18 ? "午安" : "晚安"}，${m.name || "同學"}`
        : "歡迎使用知行資料室";
}

async function loadMember() {
    try { state.member = await request("api/auth/me"); } catch { state.member = null; }
    renderUser();
    loadMemberNav();
    // 登入狀態確定後，如果正在筆記頁就重新載入
    if (location.hash.startsWith("#/notes")) loadNotes();
    else loadNoteCount();
}

async function logout() {
    try {
        await request("api/auth/logout", { method: "POST" });
        state.member = null;
        renderUser();
        loadMemberNav();
        loadNoteCount();
        if (location.hash.startsWith("#/notes")) loadNotes();
        toast("已登出");
    } catch (e) {
        toast(`登出失敗：${e.message}`, "error");
    }
}

// ================= 分類資料表 =================

const CLASS_COLUMNS = [
    { key: "oid", label: "編號", cls: "num-left" },
    { key: "title", label: "名稱", cls: "strong" },
    { key: "entity", label: "類型", render: (r) => (r.entity ? el("span", "tag", r.entity) : "—") },
    { key: "entity_data", label: "內容", cls: "clip" },
];

async function loadClass(cid) {
    const name = state.classNames.get(cid) ?? `分類 ${cid}`;
    $("#class-title").textContent = name;
    $("#class-search").value = "";
    state.classPage = 1;
    state.classSort = { key: null, dir: 1 };
    $("#class-table").replaceChildren(message("載入中…", "loading"));
    $("#class-pager").replaceChildren();
    try {
        state.classRows = await request(`api/root/co/${cid}`);
        renderClass();
    } catch (e) {
        $("#class-table").replaceChildren(message(`載入失敗：${e.message}`, "error"));
    }
}

function renderClass() {
    const name = state.classNames.get(Number(location.hash.split("/")[2])) ?? "";
    const kw = $("#class-search").value.trim().toLowerCase();
    let rows = state.classRows.filter((r) =>
        !kw || [r.title, r.entity, r.entity_data, r.oid].some((v) => String(v ?? "").toLowerCase().includes(kw)));
    $("#class-title").textContent = `${name} — ${rows.length} 筆資料`;

    if (rows.length === 0) {
        $("#class-table").replaceChildren(message(kw ? "沒有符合的資料" : "這個分類目前沒有資料"));
        $("#class-pager").replaceChildren();
        return;
    }
    rows = sortRows(rows, state.classSort);
    const totalPages = Math.ceil(rows.length / CLASS_PAGE_SIZE);
    state.classPage = Math.min(state.classPage, totalPages);
    const start = (state.classPage - 1) * CLASS_PAGE_SIZE;

    renderTable($("#class-table"), CLASS_COLUMNS, rows.slice(start, start + CLASS_PAGE_SIZE), state.classSort,
        (s) => { state.classSort = s; renderClass(); }, openDrawer);
    renderPager($("#class-pager"), state.classPage, totalPages, (p) => { state.classPage = p; renderClass(); });
}

const FIELD_LABELS = { oid: "編號", cid: "分類編號", name: "所屬分類", title: "名稱", entity: "類型", entity_data: "內容" };

function openDrawer(row) {
    $("#drawer-title").textContent = row.title || "資料明細";
    const body = $("#drawer-body");
    body.replaceChildren();
    for (const [k, v] of Object.entries(row)) body.append(el("dt", "", FIELD_LABELS[k] ?? k), el("dd", "", v ?? "—"));
    $("#drawer").classList.remove("hidden");
    $("#drawer-backdrop").classList.remove("hidden");
}
function closeDrawer() {
    $("#drawer").classList.add("hidden");
    $("#drawer-backdrop").classList.add("hidden");
}

// ================= 課程查詢 =================

const COURSE_COLUMNS = [
    { key: "code", label: "課程代碼", cls: "mono" },
    { key: "name", label: "課程名稱", cls: "strong" },
    { key: "department_name", label: "開課系所" },
    { key: "credits", label: "學分", cls: "num" },
];

async function loadCourses(page = 1) {
    const p = new URLSearchParams({ page, size: $("#course-size").value });
    const dept = $("#course-dept").value;
    const kw = $("#course-keyword").value.trim();
    if (dept) p.set("department", dept);
    if (kw) p.set("keyword", kw);

    const box = $("#course-table");
    box.classList.add("is-loading");
    try {
        const data = await request(`api/courses?${p}`);
        state.course.page = data.page;
        state.course.items = data.items;
        $("#course-count").textContent = `共 ${data.total.toLocaleString()} 門`;
        renderCourses();
        renderPager($("#course-pager"), data.page, data.total_pages, (pg) => loadCourses(pg));
    } catch (e) {
        box.replaceChildren(message(`載入失敗：${e.message}`, "error"));
        $("#course-pager").replaceChildren();
    } finally {
        box.classList.remove("is-loading");
    }
}

function renderCourses() {
    if (state.course.items.length === 0) {
        $("#course-table").replaceChildren(message("找不到符合的課程，換個關鍵字或系所試試。"));
        return;
    }
    renderTable($("#course-table"), COURSE_COLUMNS, sortRows(state.course.items, state.course.sort), state.course.sort,
        (s) => { state.course.sort = s; renderCourses(); });
}

async function loadCourseStat() {
    try {
        const d = await request("api/courses?page=1&size=1");
        $("#stat-courses").textContent = d.total.toLocaleString();
    } catch { /* 首頁數字拿不到就顯示 — */ }
}

// ================= 筆記 =================

async function loadNoteCount() {
    if (!state.member) { $("#stat-notes").textContent = "—"; return; }
    try {
        state.notes = await request("api/notes");
        $("#stat-notes").textContent = state.notes.length;
    } catch { $("#stat-notes").textContent = "—"; }
}

async function loadNotes() {
    const box = $("#notes-table");
    if (!state.member) {
        const box2 = message("登入後就能新增與管理你的筆記。");
        const link = el("a", "btn btn-primary btn-sm", "Google 登入");
        link.href = "api/auth/google/login";
        box2.append(link);
        box.replaceChildren(box2);
        $("#note-count").textContent = "";
        return;
    }
    box.replaceChildren(message("載入中…", "loading"));
    try {
        state.notes = await request("api/notes");
        $("#stat-notes").textContent = state.notes.length;
        renderNotes();
    } catch (e) {
        box.replaceChildren(message(`載入失敗：${e.message}`, "error"));
    }
}

function renderNotes() {
    $("#note-count").textContent = `共 ${state.notes.length} 則`;
    if (state.notes.length === 0) {
        $("#notes-table").replaceChildren(message("還沒有筆記，按右上角「新增筆記」開始。"));
        return;
    }
    const columns = [
        { key: "id", label: "編號", cls: "num-left" },
        { key: "title", label: "標題", cls: "strong" },
        { key: "content", label: "內容", cls: "clip" },
        { key: "created_at", label: "建立時間", render: (r) => formatDate(r.created_at) },
        {
            key: "_actions", label: "操作", sortable: false, cls: "actions",
            render: (r) => {
                const box = el("div", "row-actions");
                const edit = el("button", "btn btn-light btn-xs", "編輯");
                edit.type = "button";
                edit.addEventListener("click", (e) => { e.stopPropagation(); openNoteModal(r); });
                const del = el("button", "btn btn-light btn-xs danger-text", "刪除");
                del.type = "button";
                del.addEventListener("click", (e) => { e.stopPropagation(); askDelete(r); });
                box.append(edit, del);
                return box;
            },
        },
    ];
    renderTable($("#notes-table"), columns, sortRows(state.notes, state.noteSort), state.noteSort,
        (s) => { state.noteSort = s; renderNotes(); }, openNoteModal);
}

function openNoteModal(note = null) {
    $("#note-id").value = note?.id ?? "";
    $("#note-title").value = note?.title ?? "";
    $("#note-content").value = note?.content ?? "";
    $("#note-modal-title").textContent = note ? `編輯筆記 #${note.id}` : "新增筆記";
    $("#note-modal").classList.remove("hidden");
    setTimeout(() => $("#note-title").focus(), 30);
}

async function saveNote(e) {
    e.preventDefault();
    const id = $("#note-id").value;
    const payload = { title: $("#note-title").value.trim(), content: $("#note-content").value.trim() || null };
    if (!payload.title) return;
    const btn = $("#save-note");
    btn.disabled = true;
    try {
        await request(id ? `api/notes/${id}` : "api/notes", { method: id ? "PUT" : "POST", body: JSON.stringify(payload) });
        closeModals();
        toast(id ? "筆記已更新" : "筆記已新增");
        loadNotes();
    } catch (err) {
        toast(`儲存失敗：${err.message}`, "error");
    } finally {
        btn.disabled = false;
    }
}

function askDelete(note) {
    state.deleting = note;
    $("#confirm-text").textContent = `「${note.title}」刪除後無法復原。`;
    $("#confirm-modal").classList.remove("hidden");
}

async function confirmDelete() {
    if (!state.deleting) return;
    try {
        await request(`api/notes/${state.deleting.id}`, { method: "DELETE" });
        closeModals();
        toast("筆記已刪除");
        loadNotes();
    } catch (err) {
        toast(`刪除失敗：${err.message}`, "error");
    }
}

function closeModals() {
    $$(".modal-wrap").forEach((m) => m.classList.add("hidden"));
    state.deleting = null;
}

// ================= 系統 =================

async function loadSystem() {
    try {
        await request("api/health");
        $("#sys-health").textContent = "● 運作正常";
        $("#sys-health").className = "stat-value stat-small ok-text";
    } catch (e) {
        $("#sys-health").textContent = `● 無法連線`;
        $("#sys-health").className = "stat-value stat-small error";
    }
    try { $("#sys-version").textContent = (await request("api/version")).version; } catch { /* 略過 */ }
}

async function testError(id) {
    const out = $("#error-output");
    out.textContent = "請求中…";
    try {
        const res = await fetch(`courses/${id}`);
        const text = await res.text();
        let pretty = text;
        try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch { /* 原文 */ }
        out.textContent = `GET courses/${id}\n狀態碼：${res.status}\nX-Request-ID：${res.headers.get("X-Request-ID") ?? "（無）"}\n\n${pretty}`;
    } catch (e) {
        out.textContent = `連線失敗：${e.message}`;
    }
}

// ================= 事件 =================

window.addEventListener("hashchange", route);
$$(".seg-btn").forEach((b) => b.addEventListener("click", () => switchCatalogTab(b.dataset.tab)));
$("#logout-button").addEventListener("click", logout);

$("#class-search").addEventListener("input", () => { state.classPage = 1; renderClass(); });
$("#drawer-close").addEventListener("click", closeDrawer);
$("#drawer-backdrop").addEventListener("click", closeDrawer);

$("#course-form").addEventListener("submit", (e) => { e.preventDefault(); loadCourses(1); });
$("#course-keyword").addEventListener("input", debounce(() => loadCourses(1)));
$("#course-dept").addEventListener("change", () => loadCourses(1));
$("#course-size").addEventListener("change", () => loadCourses(1));

$("#new-note").addEventListener("click", () => openNoteModal());
$("#note-form").addEventListener("submit", saveNote);
$("#confirm-delete").addEventListener("click", confirmDelete);
$$("[data-close]").forEach((b) => b.addEventListener("click", closeModals));
$$(".modal-wrap").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) closeModals(); }));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModals(); closeDrawer(); } });
$$("#error-tests button").forEach((b) => b.addEventListener("click", () => testError(b.dataset.id)));

// ================= 初始化 =================

$("#today").textContent = new Date().toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
route();
loadRootNav();
loadMember();
loadCourseStat();
