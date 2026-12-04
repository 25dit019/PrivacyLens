const tabFrames = new Map();
const CONTEXT_PRIORITY = { clean: 0, form: 1, login: 2, signup: 3, otp: 4, payment: 5 };

chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.local.get("autoMonitor").then(settings => {
        if (typeof settings.autoMonitor === "boolean") return settings.autoMonitor;
        return chrome.storage.local.set({ autoMonitor: true }).then(() => true);
    }).then(autoMonitor => autoMonitor ? monitorOpenTabs() : undefined)
        .catch(error => console.error("PrivacyLens could not initialize settings.", error));
});

function isRestrictedUrl(url) {
    return !url || /^(chrome|edge|about|chrome-extension|view-source|devtools):/i.test(url);
}

function getFrames(tabId) {
    if (!tabFrames.has(tabId)) tabFrames.set(tabId, new Map());
    return tabFrames.get(tabId);
}

function aggregateTab(tabId) {
    const frames = Array.from(getFrames(tabId).entries()).map(([frameId, report]) => ({
        frameId,
        ...report
    }));
    const fields = [];
    frames.forEach(frame => {
        (frame.data && frame.data.fields || []).forEach(field => {
            fields.push({ ...field, frameId: frame.frameId, frameUrl: frame.frameUrl });
        });
    });
    const contextFrame = frames
        .filter(frame => frame.data)
        .sort((a, b) => (CONTEXT_PRIORITY[b.data.pageContext] || 0) - (CONTEXT_PRIORITY[a.data.pageContext] || 0))[0];
    const topFrame = frames.find(frame => frame.isTopFrame && frame.data);
    const highRisk = fields.filter(field => field.risk === "high").length;
    const mediumRisk = fields.filter(field => field.risk === "medium").length;
    return {
        success: true,
        monitoring: frames.some(frame => frame.monitoring),
        pageTitle: (topFrame && topFrame.data.pageTitle) || (contextFrame && contextFrame.data.pageTitle) || "",
        pageContext: (contextFrame && contextFrame.data.pageContext) || "clean",
        totalFields: fields.length,
        sensitiveCandidates: fields.filter(field => field.risk !== "none").length,
        highRisk,
        mediumRisk,
        fields,
        scannedAt: Math.max(0, ...frames.map(frame => frame.data && frame.data.scannedAt || 0))
    };
}

async function updateBadge(tabId) {
    const data = aggregateTab(tabId);
    const count = data.highRisk + data.mediumRisk;
    try {
        await chrome.action.setBadgeText({ tabId, text: count ? (count > 99 ? "99+" : String(count)) : "" });
        if (count) {
            await chrome.action.setBadgeBackgroundColor({
                tabId,
                color: data.highRisk ? "#ef4444" : "#f59e0b"
            });
        }
    } catch (error) {
        console.error("PrivacyLens could not update the toolbar badge.", error);
    }
}

function publishTabUpdate(tabId) {
    const data = aggregateTab(tabId);
    updateBadge(tabId);
    chrome.runtime.sendMessage({ action: "POPUP_DATA_UPDATED", data }).catch(() => {});
}

async function injectIntoTab(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (isRestrictedUrl(tab.url)) {
        return { success: false, error: "PrivacyLens cannot scan browser-internal or restricted pages." };
    }
    await chrome.scripting.insertCSS({
        target: { tabId, allFrames: true },
        files: ["highlight.css"]
    });
    await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files: ["content.js"]
    });
    return { success: true };
}

async function monitorOpenTabs() {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.filter(tab => tab.id && !isRestrictedUrl(tab.url)).map(async tab => {
        try {
            await injectIntoTab(tab.id);
        } catch (error) {
            console.debug(`PrivacyLens could not inject into tab ${tab.id}.`, error);
        }
    }));
}

async function sendToTab(tabId, message, frameId) {
    const options = frameId === undefined ? undefined : { frameId };
    try {
        return await chrome.tabs.sendMessage(tabId, message, options);
    } catch (firstError) {
        const injected = await injectIntoTab(tabId);
        if (!injected.success) return injected;
        try {
            return await chrome.tabs.sendMessage(tabId, message, options);
        } catch (retryError) {
            return {
                success: false,
                error: `Could not connect to this page: ${retryError.message || firstError.message}`
            };
        }
    }
}

function getCurrentTabId(sender) {
    return sender && sender.tab ? sender.tab.id : undefined;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "FRAME_SCAN_REPORT") {
        const tabId = getCurrentTabId(sender);
        if (tabId === undefined) return false;
        getFrames(tabId).set(sender.frameId || 0, {
            isTopFrame: Boolean(message.isTopFrame),
            frameUrl: message.frameUrl || "",
            monitoring: Boolean(message.monitoring),
            data: message.data || null
        });
        publishTabUpdate(tabId);
        return false;
    }

    if (message.action === "SCAN_UPDATED") {
        const tabId = getCurrentTabId(sender);
        if (tabId !== undefined) publishTabUpdate(tabId);
        return false;
    }

    const popupActions = [
        "POPUP_GET_STATUS", "POPUP_START_SCAN", "POPUP_STOP_SCAN",
        "POPUP_FOCUS_FIELD", "POPUP_SET_AUTO_MONITOR"
    ];
    if (!popupActions.includes(message.action)) return false;

    (async () => {
        const tabId = message.tabId || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
        if (tabId === undefined) {
            sendResponse({ success: false, error: "No active tab is available." });
            return;
        }

        if (message.action === "POPUP_SET_AUTO_MONITOR") {
            await chrome.storage.local.set({ autoMonitor: Boolean(message.enabled) });
            if (message.enabled) await monitorOpenTabs();
            sendResponse({ success: true, autoMonitor: Boolean(message.enabled) });
            return;
        }

        if (message.action === "POPUP_GET_STATUS") {
            const tab = await chrome.tabs.get(tabId);
            if (isRestrictedUrl(tab.url)) {
                sendResponse({ success: false, restricted: true, error: "This browser page cannot be scanned." });
                return;
            }
            const result = await sendToTab(tabId, { action: "GET_SCAN_STATUS" });
            if (!result || result.success === false) {
                sendResponse(result || { success: false, error: "Unable to retrieve scan status." });
                return;
            }
            await new Promise(resolve => setTimeout(resolve, 120));
            sendResponse({ ...aggregateTab(tabId), success: true });
            return;
        }

        if (message.action === "POPUP_FOCUS_FIELD") {
            const field = message.field || {};
            const result = await sendToTab(tabId, {
                action: "FOCUS_FIELD",
                fieldIndex: field.localIndex
            }, Number.isInteger(field.frameId) ? field.frameId : undefined);
            sendResponse(result || { success: false, error: "The selected field could not be focused." });
            return;
        }

        const command = message.action === "POPUP_START_SCAN" ? "START_SCAN" : "STOP_SCAN";
        const result = await sendToTab(tabId, { action: command });
        if (!result || result.success === false) {
            sendResponse(result || { success: false, error: "The requested scan action failed." });
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 120));
        sendResponse(aggregateTab(tabId));
    })().catch(error => {
        console.error("PrivacyLens popup command failed.", error);
        sendResponse({ success: false, error: error.message || "PrivacyLens could not complete that action." });
    });
    return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
    tabFrames.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === "loading" && (!changeInfo.url || changeInfo.url === tab.url)) {
        tabFrames.delete(tabId);
        chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    }
});
