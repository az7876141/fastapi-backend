const $ = (selector) => document.querySelector(selector);

let currentMember = null;

async function request(path, options = {}) {
    const response = await fetch(path, {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers,
        },
    });
    const text = await response.text();
    let body = null;
    if (text) {
        try {
            body = JSON.parse(text);
        } catch {
            body = text;
        }
    }
    if (!response.ok) {
        const detail = body && typeof body === "object"
            ? (body.error?.message ?? body.detail)
            : (typeof body === "string" && !body.trimStart().startsWith("<") ? body : "");
        throw Object.assign(new Error(detail || `HTTP ${response.status}`), { status: response.status });
    }
    return body;
}

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function getValue(item, keys, fallback = "") {
    for (const key of keys) {
        if (item[key] !== undefined && item[key] !== null && item[key] !== "") {
            return item[key];
        }
    }
    return fallback;
}

function showServiceStatus(online, message) {
    const status = $("#service-status");
    status.classList.toggle("is-online", online);
    status.classList.toggle("is-offline", !online);
    status.replaceChildren(makeElement("span", "status-dot"), document.createTextNode(message));
    $("#api-health-label").textContent = online ? "服務運作正常" : "目前無法連線";
}

async function loadServiceInfo() {
    try {
        await request("/api/health");
        showServiceStatus(true, "服務正常");
    } catch (error) {
        showServiceStatus(false, "服務無法連線");
        $("#api-health-label").textContent = error.message;
    }
    try {
        const version = await request("/api/version");
        $("#api-version-label").textContent = version?.version || "版本資訊未提供";
    } catch (error) {
        $("#api-version-label").textContent = `無法取得：${error.message}`;
    }
}

function setAuthenticatedState(member) {
    currentMember = member;
    const loggedIn = Boolean(member);
    $("#account-name").textContent = loggedIn
        ? (member.name || member.email || "已登入")
        : "訪客模式";
    $("#login-link").classList.toggle("hidden", loggedIn);
    $("#logout-button").classList.toggle("hidden", !loggedIn);
}

async function loadMember() {
    try {
        const member = await request("/api/auth/me");
        setAuthenticatedState(member);
    } catch (error) {
        if (error.status === 401) {
            setAuthenticatedState(null);
        } else {
            setAuthenticatedState(null);
            $("#account-name").textContent = `登入狀態載入失敗：${error.message}`;
        }
    }
    await loadNotes();
}

async function loadRootCategories() {
    const container = $("#root-categories");
    container.replaceChildren(makeElement("p", "loading-message", "正在載入分類…"));
    try {
        const categories = await request("/api/root");
        container.replaceChildren();
        if (!Array.isArray(categories) || categories.length === 0) {
            container.append(makeElement("p", "loading-message", "目前沒有可顯示的分類。"));
            return;
        }
        categories.forEach((category, index) => {
            const button = makeElement("button", "category-button");
            button.type = "button";
            button.dataset.cid = category.cid;
            const number = makeElement("span", "category-index", String(index + 1).padStart(2, "0"));
            const content = makeElement("span", "category-copy");
            content.append(
                makeElement("strong", "", getValue(category, ["name", "child_name"], `分類 ${category.cid}`)),
                makeElement("small", "", getValue(category, ["des", "description"], `分類 ID ${category.cid}`)),
            );
            const count = makeElement("span", "category-count", `${getValue(category, ["n"], 0)} 筆`);
            button.append(number, content, count, makeElement("span", "category-arrow", "↗"));
            button.addEventListener("click", () => loadObjects(category));
            container.append(button);
        });
    } catch (error) {
        container.replaceChildren(makeElement("p", "error-message", `分類載入失敗：${error.message}`));
    }
}

function displayLabel(key) {
    const labels = {
        cid: "分類 ID",
        oid: "資料 ID",
        pcid: "上層分類 ID",
        name: "名稱",
        pname: "上層名稱",
        des: "描述",
        description: "描述",
        n: "資料筆數",
        title: "標題",
        content: "內容",
        created_at: "建立時間",
    };
    return labels[key] || key.replaceAll("_", " ");
}

function appendObjectCard(object, index) {
    const card = makeElement("article", "object-card");
    const ordinal = makeElement("span", "object-ordinal", String(index + 1).padStart(2, "0"));
    const body = makeElement("div", "object-card-body");
    const title = getValue(object, ["name", "title", "object_name", "oname"], `資料項目 ${index + 1}`);
    body.append(makeElement("h4", "", title));
    const description = getValue(object, ["des", "description", "content"]);
    if (description) body.append(makeElement("p", "object-description", description));
    const metadata = makeElement("div", "object-metadata");
    for (const [key, value] of Object.entries(object)) {
        if (["name", "title", "object_name", "oname", "des", "description", "content"].includes(key)) continue;
        if (value !== null && value !== undefined) {
            metadata.append(makeElement("span", "", `${displayLabel(key)} · ${value}`));
        }
    }
    body.append(metadata);
    card.append(ordinal, body);
    if (object.oid !== undefined && object.oid !== null) {
        const detailButton = makeElement("button", "icon-button object-detail-button", "↗");
        detailButton.type = "button";
        detailButton.setAttribute("aria-label", `查看資料 ${object.oid} 明細`);
        detailButton.addEventListener("click", () => loadObjectDetail(object));
        card.append(detailButton);
    }
    return card;
}

async function loadObjects(category) {
    const objectList = $("#object-list");
    const categoryName = getValue(category, ["name", "child_name"], `分類 ${category.cid}`);
    $("#objects-heading").textContent = categoryName;
    $("#record-count").textContent = "載入中…";
    $("#object-detail").classList.add("hidden");
    objectList.replaceChildren(makeElement("p", "loading-message", "正在取得資料…"));
    document.querySelectorAll(".category-button").forEach((button) => {
        button.classList.toggle("is-selected", Number(button.dataset.cid) === Number(category.cid));
    });
    try {
        const records = await request(`/api/root/co/${encodeURIComponent(category.cid)}`);
        const items = Array.isArray(records) ? records : [];
        $("#record-count").textContent = `${items.length} 筆資料`;
        objectList.replaceChildren();
        if (items.length === 0) {
            objectList.append(makeElement("div", "empty-state", "這個分類目前沒有資料"));
            return;
        }
        items.forEach((item, index) => objectList.append(appendObjectCard(item, index)));
    } catch (error) {
        $("#record-count").textContent = "載入失敗";
        objectList.replaceChildren(makeElement("p", "error-message", `資料載入失敗：${error.message}`));
    }
}

async function loadObjectDetail(object) {
    const panel = $("#object-detail");
    const fields = $("#detail-fields");
    panel.classList.remove("hidden");
    fields.replaceChildren(makeElement("dd", "loading-message", "正在取得明細…"));
    try {
        const detail = await request(`/api/object/${encodeURIComponent(object.oid)}`);
        fields.replaceChildren();
        for (const [key, value] of Object.entries(detail)) {
            const term = makeElement("dt", "", displayLabel(key));
            const description = makeElement("dd", "", value === null ? "—" : String(value));
            fields.append(term, description);
        }
    } catch (error) {
        fields.replaceChildren(
            makeElement("dt", "", "無法取得詳細資料"),
            makeElement("dd", "", error.message),
        );
    }
}

async function loadMemberSubclasses(event) {
    event.preventDefault();
    const result = $("#subclass-results");
    if (!currentMember) {
        result.replaceChildren(makeElement("p", "inline-message", "請先使用 Google 登入，再查詢會員子分類。"));
        return;
    }
    const parentId = $("#parent-id").value;
    result.replaceChildren(makeElement("p", "loading-message", "正在查詢…"));
    try {
        const subclasses = await request(`/api/subclass/pcid/${encodeURIComponent(parentId)}`);
        result.replaceChildren();
        if (!Array.isArray(subclasses) || subclasses.length === 0) {
            result.append(makeElement("p", "inline-message", "這個主分類目前沒有子分類。"));
            return;
        }
        subclasses.forEach((item) => {
            const button = makeElement("button", "subclass-chip", getValue(item, ["name", "child_name"], `分類 ${item.cid}`));
            const count = getValue(item, ["n"]);
            if (count !== "") button.append(makeElement("span", "", String(count)));
            button.type = "button";
            button.addEventListener("click", () => loadObjects(item));
            result.append(button);
        });
    } catch (error) {
        result.replaceChildren(makeElement("p", "error-message", `子分類查詢失敗：${error.message}`));
    }
}

function resetNoteEditor() {
    $("#note-form").reset();
    $("#note-id").value = "";
    $("#editor-title").textContent = "寫下一則新筆記";
    $("#save-note").textContent = "儲存筆記 →";
    $("#cancel-edit").classList.add("hidden");
    $("#note-message").textContent = "";
}

function startEditingNote(note) {
    $("#note-id").value = note.id;
    $("#note-title").value = note.title || "";
    $("#note-content").value = note.content || "";
    $("#editor-title").textContent = `編輯筆記 #${note.id}`;
    $("#save-note").textContent = "更新筆記 →";
    $("#cancel-edit").classList.remove("hidden");
    $("#note-message").textContent = "";
    $("#note-title").focus();
}

function renderNote(note) {
    const item = makeElement("article", "note-item");
    const body = makeElement("div", "note-item-copy");
    body.append(makeElement("h4", "", note.title || "未命名筆記"));
    body.append(makeElement("p", "", note.content || "尚無內容"));
    if (note.created_at) {
        const date = new Date(note.created_at);
        body.append(makeElement("time", "", Number.isNaN(date.getTime()) ? note.created_at : date.toLocaleDateString("zh-TW")));
    }
    const actions = makeElement("div", "note-actions");
    const edit = makeElement("button", "icon-button", "✎");
    edit.type = "button";
    edit.setAttribute("aria-label", `編輯筆記：${note.title}`);
    edit.addEventListener("click", () => startEditingNote(note));
    const remove = makeElement("button", "icon-button delete-button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `刪除筆記：${note.title}`);
    remove.addEventListener("click", () => deleteNote(note));
    actions.append(edit, remove);
    item.append(body, actions);
    return item;
}

async function loadNotes() {
    const list = $("#notes-list");
    if (!currentMember) {
        list.replaceChildren();
        const empty = makeElement("div", "empty-notes");
        empty.append(makeElement("span", "", "✳"), makeElement("p", "", "登入以查看與編輯筆記"));
        list.append(empty);
        return;
    }
    list.replaceChildren(makeElement("p", "loading-message", "正在載入筆記…"));
    try {
        const notes = await request("/api/notes");
        list.replaceChildren();
        if (!Array.isArray(notes) || notes.length === 0) {
            const empty = makeElement("div", "empty-notes");
            empty.append(makeElement("span", "", "✳"), makeElement("p", "", "還沒有筆記，從右側開始新增。"));
            list.append(empty);
            return;
        }
        notes.forEach((note) => list.append(renderNote(note)));
    } catch (error) {
        list.replaceChildren(makeElement("p", "error-message", `筆記載入失敗：${error.message}`));
    }
}

async function saveNote(event) {
    event.preventDefault();
    if (!currentMember) {
        $("#note-message").textContent = "請先登入，才能管理筆記。";
        return;
    }
    const noteId = $("#note-id").value;
    const payload = {
        title: $("#note-title").value.trim(),
        content: $("#note-content").value.trim() || null,
    };
    const button = $("#save-note");
    button.disabled = true;
    $("#note-message").textContent = noteId ? "正在更新…" : "正在儲存…";
    try {
        await request(noteId ? `/api/notes/${encodeURIComponent(noteId)}` : "/api/notes", {
            method: noteId ? "PUT" : "POST",
            body: JSON.stringify(payload),
        });
        resetNoteEditor();
        $("#note-message").textContent = "筆記已儲存。";
        await loadNotes();
    } catch (error) {
        $("#note-message").textContent = `儲存失敗：${error.message}`;
    } finally {
        button.disabled = false;
    }
}

async function deleteNote(note) {
    if (!window.confirm(`確定要刪除「${note.title}」嗎？`)) return;
    try {
        await request(`/api/notes/${encodeURIComponent(note.id)}`, { method: "DELETE" });
        if ($("#note-id").value === String(note.id)) resetNoteEditor();
        await loadNotes();
    } catch (error) {
        $("#note-message").textContent = `刪除失敗：${error.message}`;
    }
}

async function logout() {
    try {
        await request("/api/auth/logout", { method: "POST" });
        setAuthenticatedState(null);
        resetNoteEditor();
        await loadNotes();
        $("#subclass-results").replaceChildren(makeElement("p", "inline-message", "登入後即可查詢會員子分類。"));
    } catch (error) {
        $("#account-name").textContent = `登出失敗：${error.message}`;
    }
}

$("#close-detail").addEventListener("click", () => $("#object-detail").classList.add("hidden"));
$("#subclass-form").addEventListener("submit", loadMemberSubclasses);
$("#note-form").addEventListener("submit", saveNote);
$("#cancel-edit").addEventListener("click", resetNoteEditor);
$("#refresh-notes").addEventListener("click", loadNotes);
$("#logout-button").addEventListener("click", logout);

loadServiceInfo();
loadRootCategories();
loadMember();
