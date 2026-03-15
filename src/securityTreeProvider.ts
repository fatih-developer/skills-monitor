import * as vscode from 'vscode';
import { Skill } from './skillModel';
import { SecurityReport, SecurityFinding } from './skillModel';

// ─── Tree Item Types ──────────────────────────────────────────────────────────

export class AnalysisSkillItem extends vscode.TreeItem {
  constructor(
    public readonly skill: Skill,
    public readonly report: SecurityReport
  ) {
    super(skill.name, vscode.TreeItemCollapsibleState.Collapsed);

    const icon = scoreIcon(report.score);
    this.description = `${icon} ${report.score}/100`;
    this.tooltip = new vscode.MarkdownString(
      `**${skill.name}**\n\nScore: ${report.score}/100\n\n${report.summary}`
    );
    this.iconPath = new vscode.ThemeIcon(
      report.score >= 80 ? 'shield' : report.score >= 60 ? 'warning' : 'error'
    );
    this.contextValue = 'analysisSkill';
  }
}

export class FindingItem extends vscode.TreeItem {
  constructor(public readonly finding: SecurityFinding) {
    const lineLabel = finding.line ? ` (line ${finding.line})` : '';
    super(`${finding.title}${lineLabel}`, vscode.TreeItemCollapsibleState.None);

    this.description = finding.severity.toUpperCase();
    this.tooltip = new vscode.MarkdownString(
      `**${finding.title}**\n\n${finding.description}\n\n💡 ${finding.recommendation}`
    );
    this.iconPath = new vscode.ThemeIcon(findingIcon(finding.severity));
    this.contextValue = 'finding';
  }
}

// ─── Provider ─────────────────────────────────────────────────────────────────

type AnalysisTreeItem = AnalysisSkillItem | FindingItem;

export class SecurityAnalysisProvider implements vscode.TreeDataProvider<AnalysisTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<AnalysisTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private reports: Map<string, { skill: Skill; report: SecurityReport }> = new Map();

  addReport(skill: Skill, report: SecurityReport) {
    this.reports.set(skill.id, { skill, report });
    this._onDidChangeTreeData.fire();
  }

  clear() {
    this.reports.clear();
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: AnalysisTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: AnalysisTreeItem): Promise<AnalysisTreeItem[]> {
    if (!element) {
      // Root: show all analyzed skills, sorted by score ascending (worst first)
      return Array.from(this.reports.values())
        .sort((a, b) => a.report.score - b.report.score)
        .map((r) => new AnalysisSkillItem(r.skill, r.report));
    }

    if (element instanceof AnalysisSkillItem) {
      const findings = element.report.findings;
      if (findings.length === 0) {
        const clean = new vscode.TreeItem('No issues found ✅');
        clean.iconPath = new vscode.ThemeIcon('pass-filled');
        return [clean as FindingItem];
      }

      // Sort: critical first
      const severityOrder = ['critical', 'high', 'medium', 'low', 'info'];
      return findings
        .sort(
          (a, b) =>
            severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity)
        )
        .map((f) => new FindingItem(f));
    }

    return [];
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function scoreIcon(score: number): string {
  if (score >= 90) return '🟢';
  if (score >= 70) return '🟡';
  if (score >= 50) return '🟠';
  return '🔴';
}

function findingIcon(severity: SecurityFinding['severity']): string {
  switch (severity) {
    case 'critical': return 'error';
    case 'high':     return 'warning';
    case 'medium':   return 'info';
    case 'low':      return 'circle-outline';
    case 'info':     return 'circle-outline';
  }
}
