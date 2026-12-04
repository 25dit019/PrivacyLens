(() => {
    if (window.__privacyLensInitialized) return;
    window.__privacyLensInitialized = true;

    let monitoring = false;
    let updateTimer = null;
    let discoveryTimer = null;
    let latestScan = null;
    let lastUrl = location.href;
    const observers = new Map();
    const styledShadowRoots = new WeakSet();
    const FIELD_SELECTOR = "input, textarea, select";
    const OBSERVED_ATTRIBUTES = [
        "type", "name", "id", "autocomplete", "placeholder",
        "aria-label", "aria-labelledby", "aria-placeholder", "hidden",
        "style", "role", "inputmode", "data-testid"
    ];
    const SHADOW_HIGHLIGHT_CSS = `
        .pl-risk-high{outline:2px solid rgba(239,68,68,.92)!important;outline-offset:2px!important;box-shadow:0 0 0 4px rgba(239,68,68,.16),0 0 14px rgba(239,68,68,.28)!important}
        .pl-risk-medium{outline:2px solid rgba(245,158,11,.9)!important;outline-offset:2px!important;box-shadow:0 0 0 4px rgba(245,158,11,.14),0 0 12px rgba(245,158,11,.22)!important}
        @keyframes pl-ping-glow{0%,100%{box-shadow:0 0 0 2px rgba(56,189,248,.95),0 0 0 8px rgba(56,189,248,.35),0 0 22px rgba(56,189,248,.55)}50%{box-shadow:0 0 0 3px #38bdf8,0 0 0 14px rgba(56,189,248,.12),0 0 28px rgba(56,189,248,.65)}}
        .pl-focus-ping{outline:2.5px solid #38bdf8!important;outline-offset:3px!important;animation:pl-ping-glow .75s ease-in-out 2!important}
        @media(prefers-reduced-motion:reduce){.pl-focus-ping{animation:none!important}}
    `;

    function cleanText(value, limit = 120) {
        return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
    }

    function allRoots() {
        const roots = [document];
        const visited = new Set(roots);
        for (let index = 0; index < roots.length; index += 1) {
            const root = roots[index];
            root.querySelectorAll("*").forEach(node => {
                if (node.shadowRoot && !visited.has(node.shadowRoot)) {
                    visited.add(node.shadowRoot);
                    roots.push(node.shadowRoot);
                }
            });
        }
        return roots;
    }

    function injectShadowHighlight(root) {
        if (styledShadowRoots.has(root)) return;
        if (root.querySelector("[data-privacylens-highlight]")) {
            styledShadowRoots.add(root);
            return;
        }
        if (root.adoptedStyleSheets && typeof CSSStyleSheet === "function") {
            try {
                const sheet = new CSSStyleSheet();
                sheet.replaceSync(SHADOW_HIGHLIGHT_CSS);
                root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
                styledShadowRoots.add(root);
                return;
            } catch (error) {
                console.warn("PrivacyLens constructable shadow stylesheet unavailable; using a style element.", error);
            }
        }
        const style = document.createElement("style");
        style.setAttribute("data-privacylens-highlight", "");
        style.textContent = SHADOW_HIGHLIGHT_CSS;
        root.appendChild(style);
        styledShadowRoots.add(root);
    }

    function fieldsInRoot(root) {
        return Array.from(root.querySelectorAll(FIELD_SELECTOR));
    }

    function collectFields() {
        const fields = [];
        allRoots().forEach(root => {
            if (root instanceof ShadowRoot) injectShadowHighlight(root);
            fields.push(...fieldsInRoot(root));
        });
        return fields;
    }

    function getFieldLabel(element) {
        const parts = [];
        const labels = element.labels && Array.from(element.labels)
            .map(label => label.textContent);
        if (labels && labels.length) parts.push(...labels);

        const labelledBy = element.getAttribute("aria-labelledby");
        if (labelledBy) {
            const root = element.getRootNode();
            const text = labelledBy.split(/\s+/).map(id => {
                const node = root.getElementById
                    ? root.getElementById(id)
                    : document.getElementById(id);
                return node ? node.textContent : "";
            }).join(" ");
            if (cleanText(text)) parts.push(text);
        }

        const parentLabel = element.closest("label");
        if (parentLabel) parts.push(parentLabel.textContent);

        parts.push(
            element.getAttribute("aria-label"),
            element.getAttribute("aria-placeholder"),
            element.getAttribute("placeholder"),
            element.getAttribute("title"),
            element.getAttribute("data-testid"),
            element.getAttribute("inputmode")
        );

        const previous = element.previousElementSibling;
        if (previous && /^(LABEL|SPAN|P|DIV)$/i.test(previous.tagName)) {
            parts.push(previous.textContent);
        }

        let ancestor = element.parentElement;
        for (let depth = 0; ancestor && depth < 3; depth += 1, ancestor = ancestor.parentElement) {
            const fieldCount = ancestor.querySelectorAll(FIELD_SELECTOR).length;
            if (fieldCount !== 1) continue;
            const labelNode = ancestor.querySelector(
                "label, legend, [class*='label' i], [data-testid*='label' i]"
            );
            if (labelNode && !labelNode.contains(element)) {
                parts.push(labelNode.textContent);
                break;
            }
        }

        return cleanText(Array.from(new Set(parts.map(part => cleanText(part)).filter(Boolean))).join(" "));
    }

    function classifyField(element) {
        const type = cleanText(element.getAttribute("type") || element.type, 30).toLowerCase();
        const name = cleanText(element.getAttribute("name"), 100).toLowerCase();
        const id = cleanText(element.id, 100).toLowerCase();
        const autocomplete = cleanText(element.getAttribute("autocomplete"), 50).toLowerCase();
        const label = getFieldLabel(element).toLowerCase();
        const placeholder = cleanText(
            element.getAttribute("placeholder") || element.getAttribute("aria-placeholder"),
            100
        ).toLowerCase();
        const inputmode = cleanText(element.getAttribute("inputmode"), 30).toLowerCase();
        const testid = cleanText(element.getAttribute("data-testid"), 100).toLowerCase();
        const signals = [type, name, id, autocomplete, label, placeholder, inputmode, testid].join(" ");
        const identity = [name, id, label, placeholder, testid].join(" ");
        const result = (category, risk, score, confidence, reason) => ({
            category, risk, score, confidence, reason
        });

        if (type === "password" || /current-password|new-password/.test(autocomplete) ||
            /password|passcode/.test(identity)) {
            return result("password", "high", 100, 99, "Password input or password-specific field indicator detected.");
        }
        if (/cc-number|cc-csc|cc-exp/.test(autocomplete) ||
            /credit.?card|card.?number|cvv|cvc|security.?code|payment|billing/.test(signals)) {
            return result("payment", "high", 95, 97, "Payment or card-related field indicator detected.");
        }
        if (/one-time-code/.test(autocomplete) ||
            /otp|2fa|mfa|totp|verification.?code/.test(signals)) {
            return result("otp", "high", 95, 97, "One-time password or verification code indicator detected.");
        }
        if (/aadhaar|aadhar|pan.?number|\bpan\b|passport|national.?id|ssn/.test(signals)) {
            return result("identity", "high", 90, 96, "Government identity information indicator detected.");
        }
        if (/bank.?account|account.?number|account.?no|acct.?number|\biban\b/.test(signals)) {
            return result("bank_account", "high", 85, 90, "Bank account indicator detected.");
        }
        if (/\bifsc\b|ifsc.?code/.test(signals)) {
            return result("ifsc", "medium", 65, 95, "IFSC banking code indicator detected.");
        }
        if (/date.?of.?birth|birth.?date|\bdob\b/.test(signals) ||
            ["bday", "bday-day", "bday-month", "bday-year"].includes(autocomplete)) {
            return result("date_of_birth", "medium", 70, 95, "Date of birth indicator detected.");
        }
        if (/security.?question|secret.?question/.test(signals)) {
            return result("security_question", "medium", 65, 90, "Security question indicator detected.");
        }
        if (/street.?address|address.?line|residential.?address|postal.?address|\baddress\b|zip|postal|pin.?code/.test(signals) ||
            ["street-address", "address-line1", "address-line2", "postal-code"].includes(autocomplete)) {
            return result("address", "medium", 65, 90, "Residential or postal address indicator detected.");
        }
        if (/first.?name|last.?name|\bfname\b|\blname\b|\bsurname\b|display.?name|full.?name|your.?name|customer.?name/.test(signals) ||
            ["name", "given-name", "family-name"].includes(autocomplete)) {
            return result("full_name", "medium", 65, 95, "Personal name indicator detected.");
        }
        const ambiguousLogin = /email\s*(or|\/)\s*(phone|username)|phone\s*(or|\/)\s*email/.test(identity);
        if (ambiguousLogin) {
            return result("login_id", "medium", 60, 90, "Combined email, phone, or username login identifier detected.");
        }
        if (type === "email" || autocomplete === "email" ||
            /email|e-mail/.test(identity)) {
            return result("email", "medium", 65, 99, "Email input or email-specific field indicator detected.");
        }
        if (type === "tel" || autocomplete.startsWith("tel") ||
            (inputmode === "numeric" && /phone|mobile|telephone|cell/.test(identity)) ||
            /phone|mobile|telephone|cell/.test(identity)) {
            return result("phone", "medium", 65, 95, "Telephone or mobile field indicator detected.");
        }
        if (autocomplete === "username" ||
            /\busername\b|user.?id|login/.test(identity)) {
            return result(ambiguousLogin ? "login_id" : "username", "medium", 60, 90,
                "Username or login identifier indicator detected.");
        }
        return result("general", "none", 0, 0, "No sensitive-field indicators matched.");
    }

    function isVisible(element) {
        const type = cleanText(element.getAttribute("type") || element.type, 30).toLowerCase();
        if (["hidden", "submit", "button", "reset", "image", "search"].includes(type)) return false;
        if (element.getAttribute("role") === "searchbox" ||
            element.closest('[role="search"], form[role="search"]')) return false;
        if (element.closest("[hidden], [aria-hidden='true'], .sr-only, .visually-hidden, [class*='honeypot' i], [id*='honeypot' i]")) return false;
        if (/\bhoneypot\b|\bhoney[_ -]?trap\b/i.test(`${element.name} ${element.id}`)) return false;
        for (let ancestor = element; ancestor && ancestor.nodeType === 1; ancestor = ancestor.parentElement) {
            const style = getComputedStyle(ancestor);
            if (style.display === "none" || style.visibility === "hidden" ||
                style.visibility === "collapse" || Number(style.opacity) === 0) return false;
            if (ancestor === element &&
                ((style.clip !== "auto" && /rect\(\s*0(px)?\s*,\s*0(px)?\s*,\s*0(px)?\s*,\s*0(px)?\s*\)/i.test(style.clip)) ||
                    (style.clipPath && style.clipPath !== "none"))) return false;
        }
        const rect = element.getBoundingClientRect();
        return element.getClientRects().length > 0 && rect.width >= 2 && rect.height >= 2 &&
            !(rect.right < -1000 || rect.bottom < -1000);
    }

    function removeHighlights() {
        collectFields().forEach(element => {
            element.classList.remove("pl-risk-high", "pl-risk-medium");
        });
    }

    function pageContext(fields) {
        const roots = allRoots();
        const headings = roots.flatMap(root => Array.from(root.querySelectorAll("h1,h2,[role='heading']")))
            .map(node => node.textContent).join(" ");
        const formNodes = roots.flatMap(root => Array.from(root.querySelectorAll("form")));
        const forms = formNodes.map(form =>
            [form.getAttribute("action"), form.getAttribute("name"), form.getAttribute("id")].join(" ")
        ).join(" ");
        const buttons = roots.flatMap(root => Array.from(root.querySelectorAll("button,input[type='submit'],[role='button']")))
            .map(node => node.value || node.textContent).join(" ");
        const signals = [location.href, document.title, headings, forms, buttons]
            .join(" ").toLowerCase();
        const categories = new Set(fields.map(field => field.category));
        if (categories.has("otp") || /\b(otp|2fa|mfa|verify|verification code)\b/.test(signals)) return "otp";
        if (categories.has("payment") || categories.has("identity") || categories.has("bank_account") ||
            /\b(payment|checkout|billing|kyc|identity verification)\b/.test(signals)) return "payment";
        if (/\b(sign.?up|sign.?up|register|registration|create.?account|join)\b/.test(signals) ||
            (categories.has("full_name") && categories.has("password"))) return "signup";
        if (/\b(log.?in|log.?in|sign.?in|authenticate)\b/.test(signals) ||
            (categories.has("password") && (categories.has("email") || categories.has("username") || categories.has("login_id")))) return "login";
        if (fields.some(field => field.risk !== "none") || formNodes.length) return "form";
        return "clean";
    }

    function reportFrame() {
        if (!latestScan) return;
        try {
            chrome.runtime.sendMessage({
                action: "FRAME_SCAN_REPORT",
                isTopFrame: window === window.top,
                frameUrl: location.href,
                monitoring,
                data: latestScan
            }).catch(() => {});
        } catch (error) {
            console.debug("PrivacyLens frame reporting unavailable", error);
        }
    }

    function scanPage() {
        const fields = [];
        collectFields().forEach(element => {
            if (!isVisible(element)) return;
            const classification = classifyField(element);
            const rect = element.getBoundingClientRect();
            if (monitoring && classification.risk === "high") element.classList.add("pl-risk-high");
            else element.classList.remove("pl-risk-high");
            if (monitoring && classification.risk === "medium") element.classList.add("pl-risk-medium");
            else element.classList.remove("pl-risk-medium");
            fields.push({
                localIndex: fields.length,
                tag: element.tagName.toLowerCase(),
                type: cleanText(element.getAttribute("type") || element.type, 30),
                name: cleanText(element.getAttribute("name"), 100),
                id: cleanText(element.id, 100),
                label: getFieldLabel(element),
                autocomplete: cleanText(element.getAttribute("autocomplete"), 50),
                category: classification.category,
                risk: classification.risk,
                score: classification.score,
                confidence: classification.confidence,
                reason: classification.reason,
                position: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
            });
        });
        latestScan = {
            success: true,
            pageTitle: cleanText(document.title, 150),
            pageContext: pageContext(fields),
            totalFields: fields.length,
            sensitiveCandidates: fields.filter(field => field.risk !== "none").length,
            highRisk: fields.filter(field => field.risk === "high").length,
            mediumRisk: fields.filter(field => field.risk === "medium").length,
            fields,
            scannedAt: Date.now()
        };
        reportFrame();
        return latestScan;
    }

    function notifyPopup() {
        if (!latestScan) return;
        try {
            chrome.runtime.sendMessage({ action: "SCAN_UPDATED", data: latestScan }).catch(() => {});
        } catch (error) {
            console.debug("PrivacyLens notification unavailable", error);
        }
    }

    function observeRoots() {
        allRoots().forEach(root => {
            if (observers.has(root)) return;
            const observer = new MutationObserver(handlePageChanges);
            observer.observe(root, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: OBSERVED_ATTRIBUTES
            });
            observers.set(root, observer);
        });
    }

    function handlePageChanges() {
        clearTimeout(updateTimer);
        updateTimer = setTimeout(() => {
            if (location.href !== lastUrl) lastUrl = location.href;
            observeRoots();
            if (!monitoring) return;
            scanPage();
            notifyPopup();
        }, 300);
    }

    function startMonitoring() {
        monitoring = true;
        observeRoots();
        if (discoveryTimer === null) {
            discoveryTimer = setInterval(() => {
                const oldRootCount = observers.size;
                observeRoots();
                if (observers.size !== oldRootCount || location.href !== lastUrl) handlePageChanges();
            }, 1800);
        }
        const result = scanPage();
        return result;
    }

    function stopMonitoring() {
        monitoring = false;
        observers.forEach(observer => observer.disconnect());
        observers.clear();
        if (discoveryTimer !== null) {
            clearInterval(discoveryTimer);
            discoveryTimer = null;
        }
        clearTimeout(updateTimer);
        removeHighlights();
        latestScan = scanPage();
        latestScan.monitoring = false;
        reportFrame();
        return { success: true, monitoring: false, data: latestScan, message: "Monitoring stopped and highlights removed." };
    }

    function findLocalField(index) {
        return collectFields().filter(isVisible)[Number(index)];
    }

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "START_SCAN") {
            sendResponse({ ...startMonitoring(), monitoring: true });
        } else if (request.action === "STOP_SCAN") {
            sendResponse(stopMonitoring());
        } else if (request.action === "GET_SCAN_STATUS") {
            reportFrame();
            sendResponse({ success: true, monitoring, data: latestScan });
        } else if (request.action === "FOCUS_FIELD") {
            const field = findLocalField(request.fieldIndex);
            if (field) {
                field.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
                field.classList.add("pl-focus-ping");
                setTimeout(() => field.classList.remove("pl-focus-ping"), 1800);
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: "The selected field is no longer available." });
            }
        } else {
            return false;
        }
        return true;
    });

    window.addEventListener("popstate", handlePageChanges);
    window.addEventListener("hashchange", handlePageChanges);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || !changes.autoMonitor) return;
        if (changes.autoMonitor.newValue === true) startMonitoring();
        if (changes.autoMonitor.newValue === false && monitoring) stopMonitoring();
    });

    chrome.storage.local.get({ autoMonitor: true }).then(settings => {
        if (settings.autoMonitor !== false) startMonitoring();
        else scanPage();
    }).catch(error => {
        console.error("PrivacyLens could not read auto-monitor setting.", error);
        startMonitoring();
    });
})();
