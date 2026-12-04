# 🔐 PrivacyLens – Smart Website Privacy Scanner

PrivacyLens is a browser-based privacy scanning project designed to help users identify potentially sensitive input fields on websites before submitting personal information.

It analyzes form-field metadata and highlights fields that may request sensitive information, helping users become more aware of the information websites collect.

## 🚀 Project Overview

Websites frequently request personal information through registration forms, login pages, payment forms, and other input fields.

Users may not always notice which fields request sensitive information.

PrivacyLens aims to make these fields more visible by scanning webpage forms, identifying potentially sensitive fields, and displaying their risk information through a browser extension popup.

## ✨ Key Features

- **Sensitive Field Detection:** Identifies potentially sensitive form fields.
- **Risk Classification:** Categorizes detected fields according to their potential sensitivity.
- **Visual Highlighting:** Highlights detected fields on webpages.
- **Risk Information:** Displays risk levels, scores, and confidence information in the extension popup.
- **Live Monitoring:** Detects dynamically added form fields.
- **Popup Dashboard:** Displays scanning results and field counts.
- **Privacy-Focused Scanning:** Analyzes field metadata rather than reading actual user-entered values.

### Supported Field Categories

- Password
- Payment Information
- OTP
- Identity Information
- Bank Account
- IFSC
- Date of Birth
- Address
- Full Name
- Email
- Phone Number
- General Fields

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Test pages and extension interface |
| CSS3 | Styling and field highlighting |
| JavaScript | Scanning and detection logic |
| Node.js | Backend runtime |
| Express.js | Backend server |
| Chrome Extensions API | Browser integration |
| Git & GitHub | Version control |

## 🏗️ Project Structure

```text
PrivacyLens/
│
├── backend/
│   ├── public/
│   │   ├── test-page.html
│   │   ├── test-page.css
│   │   ├── test-page.js
│   │   ├── iframe-login.html
│   │   ├── iframe-login.css
│   │   └── iframe-login.js
│   │
│   ├── server.js
│   ├── package.json
│   └── package-lock.json
│
├── extension/
│   ├── manifest.json
│   ├── background.js
│   ├── content.js
│   ├── highlight.css
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
│
├── .gitignore
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/25dit019/PrivacyLens.git
```

### 2. Open the Project

```bash
cd PrivacyLens
```

### 3. Install Backend Dependencies

```bash
cd backend
npm install
```

### 4. Start the Backend Server

```bash
npm start
```

The backend server runs locally at:

```text
http://localhost:3000
```

### 5. Check Backend Health

Open the following URL in your browser:

```text
http://localhost:3000/api/health
```

### 6. Load the Chrome Extension

1. Open Google Chrome.
2. Navigate to `chrome://extensions/`.
3. Enable Developer Mode.
4. Click **Load unpacked**.
5. Select the `extension` folder inside PrivacyLens.
6. The PrivacyLens extension should appear in your browser.

## 🧪 Testing

Start the backend server and open:

```text
http://localhost:3000/test-page
```

Test the extension using the provided test page.

Verify:
- Sensitive field detection
- Field highlighting
- Risk classification
- Popup field counts
- Dynamic field detection
- Popup reopening and restored counts

## 🔒 Privacy Approach

PrivacyLens is designed around metadata-based scanning.

The extension analyzes information such as form-field labels and attributes to identify potentially sensitive fields.

It is designed not to read actual user-entered form values.

This approach aims to help users understand what information a webpage requests without collecting the information itself.

## ⚠️ Current Limitations

- Detection is heuristic-based and may produce false positives or false negatives.
- Compatibility with all websites and embedded cross-origin forms is not guaranteed.
- Detection results should be treated as guidance, not a guarantee of website safety.
- The backend currently provides local testing functionality and is not a production security service.

## 🔮 Future Scope

- Improve detection accuracy.
- Improve compatibility with different website structures.
- Enhance cross-origin iframe handling where browser security permits.
- Add more sensitive field categories.
- Improve risk analysis and reporting.
- Deploy the backend to a cloud platform.
- Publish the browser extension for wider access.

## 🎯 Project Goal

The goal of PrivacyLens is to improve user awareness about online data collection by making potentially sensitive form fields easier to identify.

---

**Project:** PrivacyLens – Smart Website Privacy Scanner  
**Repository:** [GitHub – PrivacyLens](https://github.com/25dit019/PrivacyLens)  
**Status:** Development / Testing
