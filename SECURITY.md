# Security policy

Please report suspected vulnerabilities privately to the repository owner using GitHub private vulnerability reporting if enabled, or a private contact channel. Do not include real identity documents, credentials or exploit details in public issues. Use synthetic files for reproduction.

FormReady is a static browser-only application. It does not require user accounts or API keys. Do not add secrets to client-side code or build artifacts. Keep dependencies updated and review dependency audit results before release.

Before deploying changes, test image and PDF preparation, PDF previews, ZIP downloads, and browser console errors. Verify that no document contents leave the browser using the network inspector. GitHub Pages hosting still receives ordinary static asset requests. Browser extensions and compromised devices are outside this application's security boundary.
