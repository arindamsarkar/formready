# Security

FormReady is a static site. It has no server, no database, no accounts and no analytics. Files you open are read in the browser tab and never leave the device.

## Reporting a problem

Please report privately, not in a public issue: open the repository's **Security** tab and use **Report a vulnerability**, or contact the maintainer directly. Include the tool page, the browser and version, the file type that triggered it, and the steps. Please do not attach a document containing personal data; a synthetic file that shows the same problem is enough.

Expect an initial reply within a week. This is a one-person project, so please be patient.

## In scope

- Cross-site scripting or HTML injection through a file name, a PDF field, a document's text or a crafted input.
- A tool that sends file content anywhere on the network.
- Reading a local file the user did not choose.
- A dependency that phones home.
- Anything that makes a result silently wrong in a way a user could submit to an exam portal.

## Out of scope

- Browser or operating system vulnerabilities.
- Very large or malformed files that make the tab run out of memory. That is a device limit and the tool should refuse or warn, but it is not a security boundary.
- The colouriser model, which is fetched once from the URL recorded in `scripts/vendor.mjs` and then used locally.

## Supported versions

The `main` branch and the deployed site are supported. There are no versioned releases yet.
