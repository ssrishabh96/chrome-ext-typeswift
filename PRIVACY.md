# Privacy Policy — TypeSwift

**Last updated:** August 10, 2026

## Summary

TypeSwift runs entirely on your device. No data is collected, transmitted, or stored externally. Period.

## Data Collection

TypeSwift does **not** collect any personal information, usage data, or analytics. Zero data leaves your browser.

## Data Storage

All data is stored locally using Chrome's `chrome.storage.local` API:
- **Snippets**: Your text expansion shortcuts and their content
- **Categories**: Your custom category organization
- **Settings**: Your expansion preferences (trigger keys, notifications, etc.)
- **Usage Statistics**: Expansion counts and history (for your personal tracking only)
- **Engagement Metrics**: Feature usage tracking (stored locally, never transmitted)

This data remains on your device and is never sent to any server.

## Clipboard Access

TypeSwift requests the `clipboardRead` permission. This is used **only** when a snippet contains the `{{clipboard}}` variable. TypeSwift reads the clipboard at the moment of expansion to insert the current clipboard contents into the expanded text. Clipboard data is never stored or transmitted.

## Content Script Access

TypeSwift injects a content script into web pages to:
1. Monitor typing in text fields to detect trigger shortcuts
2. Replace trigger text with expanded snippet content
3. Display the quick search overlay when activated

The content script does not read, store, or transmit any page content, browsing history, or personal information.

## Third-Party Services

TypeSwift does not connect to any third-party services, APIs, or servers. It has zero network dependencies.

## Data Sharing

TypeSwift does not share any data with anyone. There is no data to share because nothing is collected.

## Data Retention

All data is stored locally on your device until you:
- Uninstall the extension (all data is deleted)
- Manually clear extension data via Chrome settings
- Use the Reset Stats feature in Settings

## Changes to This Policy

Any changes to this privacy policy will be documented in the extension's changelog and communicated through the extension's update notes.

## Contact

If you have questions about this privacy policy, please open an issue on the project's GitHub repository.
