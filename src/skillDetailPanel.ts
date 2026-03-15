import * as vscode from 'vscode';
import { Skill, SkillFile, SecurityReport } from './skillModel';

export class SkillDetailPanel {
  public static currentPanel: SkillDetailPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _disposables: vscode.Disposable[] = [];

  static createOrShow(
    extensionUri: vscode.Uri,
    skill: Skill,
    securityReport?: SecurityReport
  ) {
    const column = vscode.ViewColumn.Two;

    if (SkillDetailPanel.currentPanel) {
      SkillDetailPanel.currentPanel._panel.reveal(column);
      SkillDetailPanel.currentPanel.update(skill, securityReport);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'claudeSkillDetail',
      `Skill: ${skill.name}`,
      column,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')],
      }
    );

    SkillDetailPanel.currentPanel = new SkillDetailPanel(panel, extensionUri, skill, securityReport);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly _extensionUri: vscode.Uri,
    skill: Skill,
    securityReport?: SecurityReport
  ) {
    this._panel = panel;
    this._update(skill, securityReport);

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      (message) => {
        switch (message.command) {
          case 'openFile':
            vscode.workspace.openTextDocument(message.path).then((doc) =>
              vscode.window.showTextDocument(doc)
            );
            return;
          case 'copyPath':
            vscode.env.clipboard.writeText(message.path);
            vscode.window.showInformationMessage('Path copied to clipboard!');
            return;
        }
      },
      null,
      this._disposables
    );
  }

  update(skill: Skill, securityReport?: SecurityReport) {
    this._panel.title = `Skill: ${skill.name}`;
    this._update(skill, securityReport);
  }

  private _update(skill: Skill, securityReport?: SecurityReport) {
    this._panel.webview.html = this._getHtml(skill, securityReport);
  }

  dispose() {
    SkillDetailPanel.currentPanel = undefined;
    this._panel.dispose();
    while (this._disposables.length) {
      const x = this._disposables.pop();
      if (x) x.dispose();
    }
  }

  private _getHtml(skill: Skill, report?: SecurityReport): string {
    const scoreColor = report
      ? report.score >= 85 ? '#22c55e' : report.score >= 65 ? '#f59e0b' : '#ef4444'
      : '#6b7280';

    const filesHtml = skill.files
      .map((f) => {
        const icon = fileIcon(f.type);
        const size = formatBytes(f.size);
        return `
        <div class="file-row" onclick="openFile('${escapePath(f.absolutePath)}')">
          <span class="file-icon">${icon}</span>
          <span class="file-name">${escapeHtml(f.name)}</span>
          <span class="file-meta">${escapeHtml(f.relativePath)} · ${size}</span>
        </div>`;
      })
      .join('');

    const findingsHtml = report?.findings.length
      ? report.findings
          .map((f) => {
            const sev = severityBadge(f.severity);
            const lineInfo = f.line ? ` <span class="line-badge">line ${f.line}</span>` : '';
            const catBadge = f.category ? `<span class="cat-badge">${escapeHtml(f.category)}</span>` : '';
            const cweBadge = f.cwe ? `<span class="cwe-badge">${escapeHtml(f.cwe)}</span>` : '';
            const refBadge = f.ref ? `<span class="ref-badge">📎 ${escapeHtml(f.ref)}</span>` : '';
            return `
          <div class="finding finding-${f.severity}">
            <div class="finding-header">
              ${sev}${lineInfo}${catBadge}${cweBadge}
              <span class="finding-title">${escapeHtml(f.title)}</span>
            </div>
            <p class="finding-desc">${escapeHtml(f.description)}</p>
            <p class="finding-rec">💡 ${escapeHtml(f.recommendation)}</p>
            ${refBadge ? `<p class="finding-ref">${refBadge}</p>` : ''}
          </div>`;
          })
          .join('')
      : '<p class="no-findings">✅ No security findings.</p>';

    const securitySection = report
      ? `
      <section class="section">
        <h2>🛡️ Security Analysis</h2>
        <div class="score-card">
          <div class="score-value" style="color:${scoreColor}">${report.score}</div>
          <div class="score-label">/ 100</div>
          <div class="score-summary">${report.summary.replace(/\n/g, '<br>')}</div>
        </div>
        <div class="findings-list">${findingsHtml}</div>
        <p class="analyzed-at">Analyzed: ${report.analyzedAt.toLocaleString()}</p>
      </section>`
      : `
      <section class="section">
        <h2>🛡️ Security Analysis</h2>
        <p class="muted">No analysis run yet. Right-click the skill in the explorer and choose <strong>Analyze Skill Security</strong>.</p>
      </section>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Skill: ${escapeHtml(skill.name)}</title>
<style>
  :root {
    --bg: var(--vscode-editor-background);
    --fg: var(--vscode-editor-foreground);
    --border: var(--vscode-panel-border);
    --accent: var(--vscode-button-background);
    --muted: var(--vscode-descriptionForeground);
    --card-bg: var(--vscode-editorWidget-background);
    --hover: var(--vscode-list-hoverBackground);
    --font: var(--vscode-font-family);
    --font-mono: var(--vscode-editor-font-family, 'Consolas', monospace);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font);
    font-size: 13px;
    line-height: 1.6;
    padding: 20px;
    max-width: 900px;
  }
  h1 { font-size: 1.6em; font-weight: 700; margin-bottom: 4px; }
  h2 { font-size: 1.1em; font-weight: 600; margin-bottom: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .header { margin-bottom: 24px; border-bottom: 1px solid var(--border); padding-bottom: 16px; }
  .category-badge {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: 600;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .badge-global    { background: #1d4ed8; color: #fff; }
  .badge-workspace { background: #7e22ce; color: #fff; }
  .badge-custom    { background: #0f766e; color: #fff; }
  .badge-unknown   { background: #374151; color: #fff; }
  .description { color: var(--muted); margin: 8px 0; }
  .meta-row { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 8px; }
  .meta-item { font-size: 12px; color: var(--muted); }
  .meta-item strong { color: var(--fg); }
  .path-row {
    display: flex; align-items: center; gap: 8px;
    background: var(--card-bg); border: 1px solid var(--border);
    border-radius: 6px; padding: 6px 10px; margin-top: 10px;
    font-family: var(--font-mono); font-size: 12px; color: var(--muted);
    cursor: pointer;
  }
  .path-row:hover { background: var(--hover); }
  .section { margin-bottom: 28px; }
  .file-row {
    display: flex; align-items: center; gap: 8px;
    padding: 7px 10px; border-radius: 6px;
    cursor: pointer; transition: background 0.15s;
  }
  .file-row:hover { background: var(--hover); }
  .file-icon { font-size: 1em; width: 20px; text-align: center; }
  .file-name { font-weight: 500; flex: 0 0 auto; }
  .file-meta { font-size: 11px; color: var(--muted); margin-left: auto; font-family: var(--font-mono); }
  .score-card {
    display: flex; align-items: center; gap: 10px;
    background: var(--card-bg); border: 1px solid var(--border);
    border-radius: 8px; padding: 14px 18px; margin-bottom: 16px;
  }
  .score-value { font-size: 2.5em; font-weight: 800; line-height: 1; }
  .score-label { font-size: 1.2em; color: var(--muted); align-self: flex-end; padding-bottom: 4px; }
  .score-summary { flex: 1; margin-left: 8px; font-size: 13px; }
  .findings-list { display: flex; flex-direction: column; gap: 10px; }
  .finding {
    border-left: 4px solid;
    border-radius: 0 6px 6px 0;
    padding: 10px 14px;
    background: var(--card-bg);
  }
  .finding-critical { border-color: #ef4444; }
  .finding-high     { border-color: #f97316; }
  .finding-medium   { border-color: #f59e0b; }
  .finding-low      { border-color: #3b82f6; }
  .finding-info     { border-color: #6b7280; }
  .finding-header { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; flex-wrap: wrap; }
  .finding-title { font-weight: 600; }
  .finding-desc { font-size: 12px; color: var(--muted); margin: 4px 0; }
  .finding-rec { font-size: 12px; color: var(--muted); }
  .severity-badge {
    display: inline-block; padding: 1px 7px;
    border-radius: 10px; font-size: 10px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.04em;
  }
  .sev-critical { background: #ef4444; color: #fff; }
  .sev-high     { background: #f97316; color: #fff; }
  .sev-medium   { background: #f59e0b; color: #000; }
  .sev-low      { background: #3b82f6; color: #fff; }
  .sev-info     { background: #6b7280; color: #fff; }
  .line-badge {
    font-family: var(--font-mono); font-size: 11px;
    background: var(--hover); border-radius: 4px;
    padding: 1px 6px; color: var(--muted);
  }
  .no-findings { color: #22c55e; font-weight: 500; }
  .analyzed-at { font-size: 11px; color: var(--muted); margin-top: 10px; }
  .muted { color: var(--muted); }
  .cat-badge {
    display: inline-block; padding: 1px 7px; border-radius: 10px;
    font-size: 10px; font-weight: 600; background: var(--hover);
    color: var(--muted); font-family: var(--font-mono);
  }
  .cwe-badge {
    display: inline-block; padding: 1px 6px; border-radius: 4px;
    font-size: 10px; font-weight: 700; background: #1e3a5f; color: #93c5fd;
    font-family: var(--font-mono);
  }
  .ref-badge {
    display: inline-block; font-size: 11px; color: var(--muted);
    font-style: italic;
  }
  .finding-ref { margin-top: 6px; }
</style>
</head>
<body>

<div class="header">
  <div class="category-badge badge-${skill.category}">${skill.category}</div>
  <h1>${escapeHtml(skill.name)}</h1>
  <p class="description">${escapeHtml(skill.meta.description)}</p>
  <div class="meta-row">
    <div class="meta-item"><strong>Files:</strong> ${skill.files.length}</div>
    <div class="meta-item"><strong>Size:</strong> ${formatBytes(skill.fileSize)}</div>
    <div class="meta-item"><strong>Modified:</strong> ${skill.lastModified.toLocaleDateString()}</div>
    ${skill.meta.license ? `<div class="meta-item"><strong>License:</strong> ${escapeHtml(skill.meta.license)}</div>` : ''}
  </div>
  <div class="path-row" onclick="copyPath('${escapePath(skill.folderPath)}')">
    📁 ${escapeHtml(skill.folderPath)} <span style="margin-left:auto;font-size:11px">Click to copy</span>
  </div>
</div>

<section class="section">
  <h2>📄 Files</h2>
  ${filesHtml || '<p class="muted">No files found.</p>'}
</section>

${securitySection}

<script>
  const vscode = acquireVsCodeApi();
  function openFile(p) {
    vscode.postMessage({ command: 'openFile', path: p });
  }
  function copyPath(p) {
    vscode.postMessage({ command: 'copyPath', path: p });
  }
</script>
</body>
</html>`;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fileIcon(type: SkillFile['type']): string {
  switch (type) {
    case 'SKILL.md': return '⚡';
    case 'license': return '📜';
    case 'script': return '🔧';
    default: return '📄';
  }
}

function severityBadge(s: string): string {
  return `<span class="severity-badge sev-${s}">${s}</span>`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapePath(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
