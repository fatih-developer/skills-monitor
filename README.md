# Skills Monitor

A VS Code extension for browsing, searching, and security-analyzing AI Skills directly from your editor.

## Features

### 🗂️ Skills Sidebar
- Grouped tree view by category (Public / Private / User / Examples)
- Shows file count and total size per skill
- One-click to open `SKILL.md` in the editor

### 🔍 Command Palette Search
- `Skills Monitor: Search Skills...` — fuzzy filter by name or description
- Results update the tree live

### 📋 Skill Detail Panel
- Click any skill to open a rich webview
- Shows metadata (name, description, license, modified date)
- Lists all files with type icons and sizes
- Click any file in the panel to open it in the editor
- Displays latest security analysis results

### 🛡️ Security Analysis
- Scans skill files for:
  - **Critical**: Hardcoded API keys, Anthropic keys, AWS credentials
  - **High**: Prompt injection, jailbreak patterns, system override attempts
  - **Medium**: External URL references, data exfiltration, broad file system access
  - **Low**: TODO/FIXME markers, debug code, deprecated model references
  - **Info**: Missing license files
- Per-skill score (0–100)
- Analyze a single skill or all skills at once
- Results shown in the **Security Analysis** panel in the sidebar

## Getting Started

1. Install the extension
2. Open the Command Palette (`Cmd/Ctrl+Shift+P`)
3. Run `Skills Monitor: Set Skills Directory`
4. Select your skills root folder (e.g. `/mnt/skills`)
5. Skills will appear in the sidebar

## Commands

| Command | Description |
|---------|-------------|
| `Skills Monitor: Set Skills Directory` | Configure skills root path |
| `Skills Monitor: Refresh Skills` | Reload skills from disk |
| `Skills Monitor: Search Skills...` | Filter skills by name/description |
| `Skills Monitor: Show Skill Detail` | Open rich detail webview |
| `Skills Monitor: Open Skill` | Open SKILL.md in editor |
| `Skills Monitor: Analyze Skill Security` | Run security scan on one skill |
| `Skills Monitor: Analyze All Skills` | Scan all skills at once |
| `Skills Monitor: Copy Skill Path` | Copy folder path to clipboard |

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `skillsMonitor.skillsPath` | `""` | Path to the skills directory |
| `skillsMonitor.autoAnalyzeOnOpen` | `false` | Auto-analyze when opening a skill |
| `skillsMonitor.showFileSize` | `true` | Show file size in tree |

## Security Pattern Reference

The analyzer checks for 15+ security patterns organized in 5 severity levels. Patterns include:
- **Credential leaks**: API keys, tokens, passwords
- **Prompt attacks**: Injection, jailbreak, system override attempts
- **Data risks**: Exfiltration instructions, external URLs
- **Code quality**: Debug code, TODOs, deprecated models
- **Compliance**: Missing license files

## Development

```bash
npm install
npm run watch
# Press F5 in VS Code to launch Extension Development Host
```

## Requirements

- VS Code 1.85.0+
- Node.js 18+

## License

MIT
