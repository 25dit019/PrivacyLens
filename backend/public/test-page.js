(() => {
    const tabs = Array.from(document.querySelectorAll(".scenario-tab"));
    const forms = Array.from(document.querySelectorAll(".scenario-form"));
    const formNotice = document.getElementById("formNotice");
    const shadowToggle = document.getElementById("shadowToggle");
    const shadowFixture = document.getElementById("shadowFixture");
    const frameToggle = document.getElementById("frameToggle");
    const frameFixture = document.getElementById("frameFixture");
    const labels = {
        login: {
            eyebrow: "WELCOME BACK",
            title: "Sign in to your account",
            subtitle: "Use your email, phone, or username to continue."
        },
        signup: {
            eyebrow: "START SOMETHING NEW",
            title: "Create your account",
            subtitle: "A few details are all it takes to get started."
        },
        kyc: {
            eyebrow: "IDENTITY VERIFICATION",
            title: "Complete your profile",
            subtitle: "A full-form scenario to test sensitive field detection."
        }
    };

    function modeFromLocation() {
        const path = location.pathname.replace(/\/+$/, "");
        if (path === "/signup") return "signup";
        if (path === "/kyc") return "kyc";
        return "login";
    }

    function updateMode(mode, updateHistory = true) {
        const selected = labels[mode] ? mode : "login";
        tabs.forEach(tab => {
            const active = tab.dataset.mode === selected;
            tab.setAttribute("aria-selected", String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        forms.forEach(form => {
            form.hidden = form.dataset.mode !== selected;
        });
        document.getElementById("formEyebrow").textContent = labels[selected].eyebrow;
        document.getElementById("formTitle").textContent = labels[selected].title;
        document.getElementById("formSubtitle").textContent = labels[selected].subtitle;
        formNotice.hidden = true;

        if (updateHistory) {
            const path = selected === "login" ? "/login" : `/${selected}`;
            if (location.pathname !== path) history.pushState({ mode: selected }, "", path);
        }
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => updateMode(tab.dataset.mode));
        tab.addEventListener("keydown", event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const offset = event.key === "ArrowRight" ? 1 : -1;
            const next = tabs[(index + offset + tabs.length) % tabs.length];
            next.focus();
            updateMode(next.dataset.mode);
        });
    });

    forms.forEach(form => {
        form.addEventListener("submit", event => {
            event.preventDefault();
            formNotice.hidden = false;
        });
    });

    document.querySelectorAll("[data-reveal]").forEach(button => {
        button.addEventListener("click", () => {
            const input = document.getElementById(button.dataset.reveal);
            const showPassword = input.type === "password";
            input.type = showPassword ? "text" : "password";
            button.textContent = showPassword ? "Hide" : "Show";
            button.setAttribute("aria-label", `${showPassword ? "Hide" : "Show"} password`);
        });
    });

    shadowToggle.addEventListener("click", () => {
        const isOpen = shadowToggle.getAttribute("aria-expanded") === "true";
        shadowToggle.setAttribute("aria-expanded", String(!isOpen));
        shadowFixture.hidden = isOpen;
        if (isOpen || shadowFixture.shadowRoot) return;

        const host = document.createElement("div");
        host.className = "shadow-host";
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = `
            <link rel="stylesheet" href="/assets/test-page.css">
            <section class="shadow-card" aria-label="Shadow DOM sign-in component">
                <strong>Isolated component · open shadow root</strong>
                <label for="shadowEmail">Component email address</label>
                <input id="shadowEmail" name="emailAddress" type="text" inputmode="email" placeholder="you@example.com">
                <label for="shadowPassword">Component password</label>
                <input id="shadowPassword" name="portalPassword" type="text" placeholder="Password is toggled to text">
            </section>`;
        shadowFixture.appendChild(host);
    });

    frameToggle.addEventListener("click", () => {
        const isOpen = frameToggle.getAttribute("aria-expanded") === "true";
        frameToggle.setAttribute("aria-expanded", String(!isOpen));
        frameFixture.hidden = isOpen;
        if (isOpen || frameFixture.querySelector("iframe")) return;

        const iframe = document.createElement("iframe");
        iframe.className = "iframe-preview";
        iframe.title = "Embedded PrivacyLens sign-in test";
        iframe.loading = "lazy";
        iframe.src = "/iframe-login";
        frameFixture.appendChild(iframe);
    });

    window.addEventListener("popstate", () => updateMode(modeFromLocation(), false));
    updateMode(modeFromLocation(), false);
})();
