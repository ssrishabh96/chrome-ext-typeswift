# TypeSwift — Text Expansion & Snippet Manager

⚡ **Type less, do more.** TypeSwift lets you create text shortcuts that instantly expand into full text blocks anywhere on the web.

## Features

### 🚀 Instant Text Expansion
- Define trigger shortcuts (e.g., `/sig`, `/thanks`, `/hello`) that expand into full text
- Works in any text field — Gmail, Slack, Google Docs, forms, social media, code editors
- Expand on Space, Tab, or Enter (configurable)
- Case-sensitive or case-insensitive matching

### 📝 Dynamic Variables
Insert live data into your snippets that fills in automatically:
- `{{date}}`, `{{shortdate}}`, `{{isodate}}` — Current date in various formats
- `{{time}}`, `{{time24}}` — Current time
- `{{timestamp}}` — ISO timestamp
- `{{dayofweek}}`, `{{month}}`, `{{year}}` — Date components
- `{{tomorrow}}`, `{{nextweek}}` — Future dates
- `{{clipboard}}` — Current clipboard contents
- `{{cursor}}` — Cursor position after expansion
- `{{domain}}`, `{{url}}`, `{{title}}` — Current page info
- `{{random}}`, `{{uuid}}` — Random strings

### 📂 Categories & Organization
- Organize snippets into categories (General, Email, Code, Social, and custom)
- Color-coded category icons
- Filter by category in the side panel
- Full-text search across triggers, titles, content, descriptions, and tags

### ⚡ Quick Search Overlay
- Press `Ctrl+Shift+Space` (or `⌘+Shift+Space` on Mac) to open the quick search
- Search and insert any snippet without remembering the trigger
- Keyboard navigation (↑↓ to navigate, Enter to insert, ESC to close)

### 📊 Usage Statistics
- Track total expansions and characters saved
- Time saved calculator (based on typing speed)
- 14-day activity chart
- Expansion history with timestamps
- Per-snippet use count

### 🔄 Import/Export
- Export all snippets, categories, and settings as JSON
- Import snippets from a JSON file
- Merge imports (skip duplicates, add new)

### 🎨 Beautiful Side Panel UI
- Full side panel interface (not a tiny popup)
- Dark mode support (follows system preference)
- Smooth animations and transitions
- Accessible: ARIA roles, focus rings, keyboard navigation
- Responsive design

### 🔒 100% Private
- All data stored locally in your browser
- No server, no cloud, no accounts
- No data ever leaves your device
- Open source

## Installation

1. Download or clone this repository
2. Open `chrome://extensions/` in Chrome
3. Enable "Developer mode" (top right)
4. Click "Load unpacked" and select the `typeswift/` directory
5. Pin the ⚡ icon to your toolbar

## Usage

1. **Create a snippet**: Click the ⚡ icon → Click + → Set a trigger, title, and content
2. **Use a snippet**: Type your trigger (e.g., `/sig`) in any text field, then press Space or Tab
3. **Quick search**: Press `Ctrl+Shift+Space` to search and insert snippets
4. **Right-click**: Select text → "Create snippet from selection" to save text as a snippet

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+E` / `⌘+Shift+E` | Open TypeSwift side panel |
| `Ctrl+Shift+Space` / `⌘+Shift+Space` | Quick snippet search overlay |

## Default Snippets

TypeSwift comes with 5 starter snippets:

| Trigger | Title | Preview |
|---|---|---|
| `/hello` | Friendly Greeting | Hi there! 👋 Hope you're having a great {{dayofweek}}! |
| `/sig` | Email Signature | Best regards, ... Sent on {{date}} |
| `/thanks` | Thank You Reply | Thank you for your message! ... |
| `/log` | Console Log | console.log('[{{time}}] ...'); |
| `/lgtm` | Code Review | LGTM! ✅ Clean implementation. |

## Permissions

- **sidePanel**: Persistent side panel UI
- **storage**: Save snippets and settings locally
- **contextMenus**: Right-click menu to create snippets from selected text
- **clipboardRead**: Only used when a snippet contains `{{clipboard}}`
- **activeTab**: Required for quick search overlay

## Privacy

TypeSwift is 100% private. See [PRIVACY.md](PRIVACY.md) for details.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT
