import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(CURRENT_DIR, "public");
const VALID_PORT = Number.isInteger(PORT) && PORT > 0 && PORT <= 65535;

if (!VALID_PORT) {
    throw new Error("PORT must be an integer between 1 and 65535.");
}

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use((req, res, next) => {
    res.set({
        "Content-Security-Policy": "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; frame-src 'self'; connect-src 'self'; form-action 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN"
    });
    next();
});
app.use("/assets", express.static(PUBLIC_DIR, { fallthrough: false, maxAge: 0 }));

app.get("/", (req, res) => {
    res.json({
        name: "PrivacyLens",
        version: "2.1.0",
        status: "running",
        description: "Local-first browser privacy protection test backend",
        testLab: "/test-page"
    });
});

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        status: "healthy",
        version: "2.1.0",
        uptimeSeconds: Math.floor(process.uptime())
    });
});

app.get(["/test-page", "/login", "/signup", "/kyc"], (req, res, next) => {
    res.sendFile(path.join(PUBLIC_DIR, "test-page.html"), error => {
        if (error) next(error);
    });
});

app.get("/iframe-login", (req, res, next) => {
    res.sendFile(path.join(PUBLIC_DIR, "iframe-login.html"), error => {
        if (error) next(error);
    });
});

app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: "Route not found",
        available: ["/", "/api/health", "/test-page", "/login", "/signup", "/kyc", "/iframe-login"]
    });
});

app.use((error, req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }
    console.error("PrivacyLens backend request failed.", error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
        ? error.status
        : 500;
    res.status(status).json({
        success: false,
        error: status === 404
            ? "Static asset not found"
            : "The test backend could not serve this request."
    });
});

app.listen(PORT, () => {
    console.log(`PrivacyLens test backend running at http://localhost:${PORT}`);
});
