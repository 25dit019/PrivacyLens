const scanBtn = document.getElementById("scanBtn");
const stopBtn = document.getElementById("stopBtn");
const statusText = document.getElementById("statusText");
const statusCard = document.querySelector(".status-card");
const totalFields = document.getElementById("totalFields");
const candidates = document.getElementById("candidates");
const highRisk = document.getElementById("highRisk");
const mediumRisk = document.getElementById("mediumRisk");
const fieldList = document.getElementById("fieldList");
const fieldCount = document.getElementById("fieldCount");
const siteDomain = document.getElementById("siteDomain");
const contextPill = document.getElementById("contextPill");
const autoMonitorToggle = document.getElementById("autoMonitorToggle");
const exposureValue = document.getElementById("exposureValue");
const exposureBar = document.getElementById("exposureBar");

let monitoring = false;
let currentFields = [];
let currentFilter = "all";
const CONTEXT_LABELS = {
    login: "LOGIN PAGE",
    signup: "SIGN UP PAGE",
    otp: "OTP / 2FA",
    payment: "PAYMENT / KYC",
    form: "SENSITIVE FORM",
    clean: "CLEAN PAGE"
};

async function sendAction(action, payload = {}) {
    return chrome.runtime.sendMessage({ action, ...payload });
}

function setStatus(text, isError = false) {
    statusText.textContent = text;
    statusCard.classList.toggle("error", isError);
}

function updateButtons() {
    scanBtn.disabled = monitoring;
    stopBtn.disabled = !monitoring;
}

function renderContext(context) {
    const key = CONTEXT_LABELS[context] ? context : "clean";
    contextPill.textContent = CONTEXT_LABELS[key];
    contextPill.className = `context-pill context-${key}`;
}

function updateExposure(data) {
    const total = Number(data.totalFields) || 0;
    const high = Number(data.highRisk) || 0;
    const medium = Number(data.mediumRisk) || 0;
    const percent = total ? Math.min(100, Math.round(((high + medium * 0.55) / total) * 100)) : 0;
    exposureValue.textContent = `${percent}%`;
    exposureBar.style.width = `${percent}%`;
    exposureBar.parentElement.setAttribute("aria-valuenow", String(percent));
}

function renderResults(data) {
    if (!data || !Array.isArray(data.fields)) return;
    currentFields = data.fields;
    totalFields.textContent = data.totalFields ?? currentFields.length;
    candidates.textContent = data.sensitiveCandidates ?? 0;
    highRisk.textContent = data.highRisk ?? 0;
    mediumRisk.textContent = data.mediumRisk ?? 0;
    fieldCount.textContent = String(currentFields.length);
    monitoring = Boolean(data.monitoring);
    renderContext(data.pageContext);
    updateExposure(data);
    updateButtons();
    renderFieldCards();
}

function renderFieldCards() {
    fieldList.replaceChildren();
    const visibleFields = currentFields.filter(field =>
        currentFilter === "all" || field.risk === currentFilter
    );
    if (!visibleFields.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = currentFields.length
            ? `No ${currentFilter} risk fields detected.`
            : "No visible fields detected on this page.";
        fieldList.appendChild(empty);
        return;
    }

    visibleFields.forEach(field => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "field-item";
        item.setAttribute("aria-label", `Focus ${field.category || "field"} field`);

        const heading = document.createElement("div");
        heading.className = "field-heading";
        const category = document.createElement("strong");
        category.textContent = (field.category || "Unknown").replace(/_/g, " ").toUpperCase();
        const risk = document.createElement("span");
        const riskValue = (field.risk || "none").toLowerCase();
        risk.className = `risk-badge ${riskValue}`;
        risk.textContent = riskValue.toUpperCase();
        heading.append(category, risk);

        const metrics = document.createElement("div");
        metrics.className = "field-metrics";
        metrics.textContent = `${field.type || field.tag || "Field"} · Score ${Number(field.score) || 0}/100 · ${Number(field.confidence) || 0}% confidence`;

        const details = document.createElement("p");
        details.textContent = `Label: ${field.label || field.name || field.id || "Not available"}`;
        const reason = document.createElement("p");
        reason.className = "field-reason";
        reason.textContent = field.reason || "Select to locate this field on the page.";

        item.append(heading, metrics, details, reason);
        item.addEventListener("click", async () => {
            setStatus("Locating selected field…");
            try {
                const response = await sendAction("POPUP_FOCUS_FIELD", { field });
                if (!response || !response.success) {
                    throw new Error(response && response.error || "That field could not be located.");
                }
                setStatus("Field highlighted on page");
            } catch (error) {
                setStatus(error.message || "Unable to focus this field.", true);
            }
        });
        fieldList.appendChild(item);
    });
}

async function loadCurrentSite() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) {
        siteDomain.textContent = "Unavailable";
        return;
    }
    try {
        siteDomain.textContent = new URL(tab.url).hostname || "Browser page";
    } catch (error) {
        siteDomain.textContent = "Browser page";
    }
}

async function restoreScanStatus() {
    try {
        await loadCurrentSite();
        const [settings, response] = await Promise.all([
            chrome.storage.local.get({ autoMonitor: true }),
            sendAction("POPUP_GET_STATUS")
        ]);
        autoMonitorToggle.checked = settings.autoMonitor !== false;
        if (!response || !response.success) {
            setStatus(response && response.error || "This page is unavailable to scan.", true);
            return;
        }
        renderResults(response);
        setStatus(response.monitoring ? "Live monitoring active" : "Ready to scan");
    } catch (error) {
        setStatus(error.message || "Unable to connect to this page.", true);
    }
}

scanBtn.addEventListener("click", async () => {
    setStatus("Scanning page and embedded frames…");
    scanBtn.disabled = true;
    try {
        const response = await sendAction("POPUP_START_SCAN");
        if (!response || !response.success) throw new Error(response && response.error || "Scan failed.");
        renderResults(response);
        setStatus("Live monitoring active");
    } catch (error) {
        monitoring = false;
        updateButtons();
        setStatus(error.message || "Unable to scan this page.", true);
    }
});

stopBtn.addEventListener("click", async () => {
    setStatus("Stopping page monitoring…");
    try {
        const response = await sendAction("POPUP_STOP_SCAN");
        if (!response || !response.success) throw new Error(response && response.error || "Unable to stop monitoring.");
        renderResults(response);
        monitoring = false;
        updateButtons();
        setStatus("Monitoring stopped");
    } catch (error) {
        setStatus(error.message || "Unable to stop monitoring.", true);
    }
});

autoMonitorToggle.addEventListener("change", async () => {
    autoMonitorToggle.disabled = true;
    try {
        const response = await sendAction("POPUP_SET_AUTO_MONITOR", {
            enabled: autoMonitorToggle.checked
        });
        if (!response || !response.success) throw new Error(response && response.error || "Could not update auto-monitor.");
        setStatus(response.autoMonitor ? "Auto-monitor enabled for pages" : "Auto-monitor disabled");
        if (response.autoMonitor) {
            const scan = await sendAction("POPUP_START_SCAN");
            if (scan && scan.success) renderResults(scan);
        } else {
            const scan = await sendAction("POPUP_STOP_SCAN");
            if (scan && scan.success) renderResults(scan);
        }
    } catch (error) {
        autoMonitorToggle.checked = !autoMonitorToggle.checked;
        setStatus(error.message || "Could not update auto-monitor.", true);
    } finally {
        autoMonitorToggle.disabled = false;
    }
});

document.querySelectorAll(".filter").forEach(button => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".filter").forEach(filter => {
            const active = filter === button;
            filter.classList.toggle("active", active);
            filter.setAttribute("aria-selected", String(active));
        });
        currentFilter = button.dataset.filter;
        renderFieldCards();
    });
});

chrome.runtime.onMessage.addListener(message => {
    if (message.action === "POPUP_DATA_UPDATED" && message.data) {
        renderResults(message.data);
        setStatus(message.data.monitoring ? "Live monitoring active" : "Page scan updated");
    }
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.autoMonitor) {
        autoMonitorToggle.checked = changes.autoMonitor.newValue !== false;
    }
});

restoreScanStatus();
